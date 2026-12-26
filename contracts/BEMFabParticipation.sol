// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IFixedFabXVoteAdapter} from "./interfaces/IFixedFabXVoteAdapter.sol";
import {IRestrictedSwapRouter} from "./interfaces/IRestrictedSwapRouter.sol";
import {IGateTable} from "./interfaces/IGateTable.sol";

/// @title BEMFabParticipation
/// @notice Fixed X Layer BEM → FAB participation for one registered 拼好矿 project.
/// @dev This contract is a deployable work package. It does not claim that the local vote adapter
/// interface is the Fab X ABI. A real adapter must be supplied only after the required fork replay.
contract BEMFabParticipation is Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant TOKEN_SCALE = 1e8;
    uint256 public constant BASE_FAB_CAP = 100 * TOKEN_SCALE;
    uint256 public constant FAB_PER_NAND_GATE = 10 * TOKEN_SCALE;

    address public constant OFFICIAL_BEM = 0x60e62Efa9405d6873C5deaBD4E6CC91c25363952;
    address public constant OFFICIAL_FAB = 0x72F349B1Eee7833B26f8C81a8410775A4e231ed2;
    IERC20 public immutable bem;
    IERC20 public immutable fab;
    IERC721 public immutable tapeCodeTest1;
    IGateTable public immutable gateTable;
    IRestrictedSwapRouter public immutable router;
    IFixedFabXVoteAdapter public immutable voteAdapter;
    address public immutable settlementSource;
    uint256 public immutable projectId;
    bytes32 public immutable routeHash;

    enum Status { VotingLocked, Settled, FabHandled }

    struct Position {
        address owner;
        uint256 bemAmount;
        uint256 fabAmount;
        uint256 epoch;
        uint256 project;
        uint256 acceptedVotes;
        uint256 eligibleFabForRewards;
        uint256 ineligibleFab;
        uint256 settlementAmount;
        Status status;
        bool claimed;
    }

    uint256 public nextPositionId = 1;
    mapping(uint256 => Position) public positions;
    mapping(uint256 => uint256) public totalAcceptedVotes;
    /// @notice Every FAB unit actually accepted by the vote adapter for an epoch.
    mapping(uint256 => uint256) public totalFabVoted;
    /// @notice Only the cap-qualified portion used to share settlement rewards.
    mapping(uint256 => uint256) public eligibleFabForRewards;
    /// @notice FAB voted without reward eligibility because it exceeded the NFT cap.
    mapping(uint256 => uint256) public ineligibleFabVoted;
    mapping(uint256 => uint256) public settledReward;
    mapping(uint256 => uint256) public settledVotes;
    mapping(uint256 => bool) public epochSettled;

    event PositionCreated(
        uint256 indexed positionId,
        address indexed owner,
        uint256 indexed epoch,
        uint256 bemAmount,
        uint256 fabAmount,
        uint256 acceptedVotes,
        uint256 eligibleFabForRewards,
        uint256 ineligibleFab,
        uint256 projectId
    );
    event EpochSettled(uint256 indexed epoch, uint256 actualFabReceived, uint256 totalFabVoted, uint256 eligibleFabForRewards);
    event SettlementClaimed(uint256 indexed positionId, address indexed owner, uint256 amount);
    event ExcessSwept(address indexed token, address indexed to, uint256 amount);

    error ZeroAddress();
    error InvalidConfig();
    error InvalidAmount();
    error DeadlineExpired();
    error RouteNotAllowed();
    error OutputTooLow();
    error AdapterNotConfigured();
    error InvalidAdapterResult();
    error DuplicateTokenId();
    error NotOwnerOfNFT(uint256 tokenId);
    error NoNandGates(uint256 tokenId);
    error EpochAlreadySettled();
    error EpochNotClosed();
    error InvalidSettlementVotes();
    error NoSettlement();
    error AlreadyClaimed();
    error NotPositionOwner();
    error SweepExceedsExcess();
    error NotPaused();

    constructor(
        address tapeCodeTest1_,
        address gateTable_,
        address router_,
        address voteAdapter_,
        address settlementSource_,
        uint256 projectId_,
        bytes32 routeHash_
    ) Ownable(msg.sender) {
        if (
            tapeCodeTest1_ == address(0) || gateTable_ == address(0) || router_ == address(0) || voteAdapter_ == address(0) ||
            settlementSource_ == address(0) || routeHash_ == bytes32(0) || projectId_ == 0
        ) revert InvalidConfig();
        bem = IERC20(OFFICIAL_BEM);
        fab = IERC20(OFFICIAL_FAB);
        tapeCodeTest1 = IERC721(tapeCodeTest1_);
        gateTable = IGateTable(gateTable_);
        router = IRestrictedSwapRouter(router_);
        voteAdapter = IFixedFabXVoteAdapter(voteAdapter_);
        settlementSource = settlementSource_;
        projectId = projectId_;
        routeHash = routeHash_;
    }

    /// @notice Returns the verified cap from the NFT IDs supplied by the caller.
    /// @dev IDs must be strictly increasing. This prevents duplicate counting while leaving NFT
    /// discovery to the wallet or a read-only indexer.
    function fabCap(address owner_, uint256[] calldata tokenIds) public view returns (uint256 cap, uint256 gates) {
        uint256 previous = 0;
        for (uint256 i; i < tokenIds.length; ++i) {
            uint256 tokenId = tokenIds[i];
            if (i > 0 && tokenId <= previous) revert DuplicateTokenId();
            previous = tokenId;
            if (tapeCodeTest1.ownerOf(tokenId) != owner_) revert NotOwnerOfNFT(tokenId);
            uint256 tokenGates = gateTable.gatesOf(tokenId);
            if (tokenGates == 0) revert NoNandGates(tokenId);
            gates += tokenGates;
        }
        uint256 nftCap = gates * FAB_PER_NAND_GATE;
        cap = nftCap > BASE_FAB_CAP ? nftCap : BASE_FAB_CAP;
    }

    /// @notice Swaps BEM into FAB and binds the actual output to a fixed-project vote position.
    /// @param routeData The exact pre-approved route payload. Its hash is immutable.
    /// @param tokenIds Verified TapeCode-Test1 IDs used for the cap. The UI supplies this list.
    function participate(
        uint256 bemAmount,
        uint256 minFabOut,
        uint256 deadline,
        bytes calldata routeData,
        uint256[] calldata tokenIds
    ) external nonReentrant whenNotPaused returns (uint256 positionId) {
        if (bemAmount == 0 || minFabOut == 0) revert InvalidAmount();
        if (deadline < block.timestamp) revert DeadlineExpired();
        if (keccak256(routeData) != routeHash) revert RouteNotAllowed();

        (uint256 cap,) = fabCap(msg.sender, tokenIds);
        uint256 bemBefore = bem.balanceOf(address(this));
        bem.safeTransferFrom(msg.sender, address(this), bemAmount);
        uint256 receivedBem = bem.balanceOf(address(this)) - bemBefore;
        if (receivedBem == 0) revert InvalidAmount();

        (uint256 actualBemSpent, uint256 actualFab) = _swapAndMeasure(receivedBem, bemBefore, minFabOut, deadline, routeData);
        // The NFT cap only controls reward eligibility. All actual FAB is still voted and
        // attributed to the position, so an oversized BEM input cannot strand or roll back
        // the principal that was already converted and voted.
        uint256 eligible = actualFab > cap ? cap : actualFab;
        uint256 ineligible = actualFab - eligible;

        uint256 currentEpoch = voteAdapter.currentEpoch();
        _safeTransfer(fab, address(voteAdapter), actualFab);
        (uint256 epoch, uint256 acceptedVotes) = voteAdapter.voteForProject(msg.sender, actualFab, projectId);
        if (epoch != currentEpoch || acceptedVotes == 0 || acceptedVotes != actualFab) revert InvalidAdapterResult();

        uint256 refund = receivedBem - actualBemSpent;
        if (refund > 0) _safeTransfer(bem, msg.sender, refund);

        positionId = nextPositionId++;
        positions[positionId] = Position({
            owner: msg.sender,
            bemAmount: actualBemSpent,
            fabAmount: actualFab,
            epoch: epoch,
            project: projectId,
            acceptedVotes: acceptedVotes,
            eligibleFabForRewards: eligible,
            ineligibleFab: ineligible,
            settlementAmount: 0,
            status: Status.VotingLocked,
            claimed: false
        });
        totalAcceptedVotes[epoch] += acceptedVotes;
        totalFabVoted[epoch] += actualFab;
        eligibleFabForRewards[epoch] += eligible;
        ineligibleFabVoted[epoch] += ineligible;
        emit PositionCreated(positionId, msg.sender, epoch, actualBemSpent, actualFab, acceptedVotes, eligible, ineligible, projectId);
    }

    /// @notice Records actual FAB paid by a fixed settlement source for one completed epoch.
    /// @dev The source must transfer the actual FAB into this contract in the same call.
    function settleEpoch(uint256 epoch, uint256 totalVotes, uint256 actualFabAmount) external nonReentrant whenNotPaused {
        if (msg.sender != settlementSource) revert NotPositionOwner();
        if (epochSettled[epoch]) revert EpochAlreadySettled();
        // Settlement is only valid after the vote adapter has advanced past this epoch.
        // This prevents an early settlement from excluding later positions in the same week.
        if (epoch >= voteAdapter.currentEpoch()) revert EpochNotClosed();
        if (totalVotes == 0 || totalVotes != totalFabVoted[epoch]) revert InvalidSettlementVotes();
        if (actualFabAmount == 0) revert NoSettlement();
        uint256 beforeBalance = fab.balanceOf(address(this));
        fab.safeTransferFrom(msg.sender, address(this), actualFabAmount);
        uint256 actual = fab.balanceOf(address(this)) - beforeBalance;
        if (actual == 0) revert NoSettlement();
        epochSettled[epoch] = true;
        settledReward[epoch] = actual;
        settledVotes[epoch] = eligibleFabForRewards[epoch];
        emit EpochSettled(epoch, actual, totalVotes, settledVotes[epoch]);
    }

    /// @notice Claims the pro-rata FAB amount from an actual settled epoch.
    function claimSettlement(uint256 positionId) external nonReentrant {
        Position storage position = positions[positionId];
        if (position.owner != msg.sender) revert NotPositionOwner();
        if (position.claimed) revert AlreadyClaimed();
        if (!epochSettled[position.epoch]) revert NoSettlement();
        uint256 amount = 0;
        if (settledVotes[position.epoch] > 0 && position.eligibleFabForRewards > 0) {
            amount = settledReward[position.epoch] * position.eligibleFabForRewards / settledVotes[position.epoch];
        }
        position.claimed = true;
        position.settlementAmount = amount;
        position.status = Status.FabHandled;
        if (amount > 0) _safeTransfer(fab, msg.sender, amount);
        emit SettlementClaimed(positionId, msg.sender, amount);
    }

    function pause() external onlyOwner { _pause(); emit Paused(msg.sender); }
    function unpause() external onlyOwner { _unpause(); emit Unpaused(msg.sender); }

    /// @notice Moves only accidental, unreserved token balances while paused.
    function emergencySweep(address token, address to, uint256 amount) external onlyOwner {
        if (!paused()) revert NotPaused();
        if (to == address(0)) revert ZeroAddress();
        uint256 available = IERC20(token).balanceOf(address(this));
        if (token == address(fab)) {
            uint256 reserved = 0;
            for (uint256 i = 1; i < nextPositionId; ++i) {
                Position memory p = positions[i];
                if (!p.claimed && epochSettled[p.epoch] && settledVotes[p.epoch] > 0) {
                    reserved += settledReward[p.epoch] * p.eligibleFabForRewards / settledVotes[p.epoch];
                }
            }
            if (available < reserved || amount > available - reserved) revert SweepExceedsExcess();
        } else if (token != address(bem)) {
            revert InvalidConfig();
        } else if (amount > available) {
            revert SweepExceedsExcess();
        }
        _safeTransfer(IERC20(token), to, amount);
        emit ExcessSwept(token, to, amount);
    }

    function _forceApprove(IERC20 token, address spender, uint256 amount) private {
        token.forceApprove(spender, amount);
    }

    function _swapAndMeasure(
        uint256 receivedBem,
        uint256 bemBefore,
        uint256 minFabOut,
        uint256 deadline,
        bytes calldata routeData
    ) private returns (uint256 actualBemSpent, uint256 actualFab) {
        _forceApprove(bem, address(router), receivedBem);
        uint256 fabBefore = fab.balanceOf(address(this));
        uint256 routerReportedOut = router.swapExactInput(address(bem), address(fab), receivedBem, minFabOut, deadline, routeData);
        actualBemSpent = receivedBem - (bem.balanceOf(address(this)) - bemBefore);
        actualFab = fab.balanceOf(address(this)) - fabBefore;
        _forceApprove(bem, address(router), 0);
        if (routerReportedOut < minFabOut || actualBemSpent == 0 || actualFab < minFabOut) revert OutputTooLow();
    }

    function _safeTransfer(IERC20 token, address to, uint256 amount) private {
        token.safeTransfer(to, amount);
    }
}
