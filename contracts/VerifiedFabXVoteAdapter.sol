// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @notice ABI recovered from the deployed Fab X Vote bytecode and replayed on an X Layer fork.
/// @dev This wrapper is a deployment candidate only after the appId/payee values are supplied and
/// replayed again at the deployment block. It deliberately does not guess those values.
interface IVerifiedFabXVote {
    function deposit(uint256 amount) external;
    function vote(uint256 app, uint256 amount, uint256 week) external;
    function weekOf(uint256 time) external view returns (uint256);
    function weeklyRecipient(uint256 week, uint256 app) external view returns (address);
    function withdraw(uint256 amount) external;
}

interface IFixedParticipationSink {
    function currentEpoch() external view returns (uint256);
}

bytes4 constant VERIFIED_SEL_USED = 0x422616d3; // (week, wallet) -> votes used by wallet
bytes4 constant VERIFIED_SEL_APP = 0x61acc37e; // (app) -> (name, url, payee)

/// @dev One account per BEM participation call. A shared account would make Fab X's per-wallet
/// used-vote accounting ambiguous. The owner can withdraw only when Fab X itself unlocks stake.
contract VerifiedFabXVoterAccount {
    using SafeERC20 for IERC20;

    IERC20 public immutable fab;
    IVerifiedFabXVote public immutable fabx;
    uint256 public immutable appId;
    address public immutable owner;
    address public immutable adapter;
    uint256 public immutable epoch;
    bool public voted;

    event Voted(uint256 indexed epoch, uint256 amount, uint256 acceptedVotes);
    event Withdrawn(uint256 amount);

    error OnlyOwner();
    error OnlyAdapter();
    error InvalidVoteResult();
    error AlreadyVoted();

    constructor(IERC20 fab_, IVerifiedFabXVote fabx_, uint256 appId_, address owner_, address adapter_, uint256 epoch_) {
        fab = fab_;
        fabx = fabx_;
        appId = appId_;
        owner = owner_;
        adapter = adapter_;
        epoch = epoch_;
        fab_.forceApprove(address(fabx_), type(uint256).max);
    }

    function voteOnce(uint256 amount) external onlyAdapter returns (uint256 acceptedVotes) {
        if (voted) revert AlreadyVoted();
        voted = true;
        uint256 beforeUsed = usedIn(epoch);
        fabx.deposit(amount);
        fabx.vote(appId, amount, epoch);
        uint256 afterUsed = usedIn(epoch);
        acceptedVotes = afterUsed - beforeUsed;
        if (acceptedVotes != amount) revert InvalidVoteResult();
        emit Voted(epoch, amount, acceptedVotes);
    }

    function withdraw(uint256 amount) external onlyOwner {
        fabx.withdraw(amount);
        uint256 balance = fab.balanceOf(address(this));
        if (balance > 0) fab.safeTransfer(owner, balance);
        emit Withdrawn(amount);
    }

    function usedIn(uint256 week) public view returns (uint256 used) {
        (bool ok, bytes memory data) = address(fabx).staticcall(
            abi.encodeWithSelector(VERIFIED_SEL_USED, week, address(this))
        );
        if (!ok || data.length < 32) revert InvalidVoteResult();
        used = abi.decode(data, (uint256));
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert OnlyOwner();
        _;
    }

    modifier onlyAdapter() {
        if (msg.sender != adapter) revert OnlyAdapter();
        _;
    }
}

/// @notice Adapter seam for BEMFabParticipation using the verified Fab X selectors.
/// @dev `expectedPayee` and `fixedProjectId` are constructor inputs. They must be filled from the
/// current app record, and the current weeklyRecipient must still match at each vote. No app or payee
/// is hard-coded here because the deployed board can change before launch.
contract VerifiedFabXVoteAdapter {
    using SafeERC20 for IERC20;

    IERC20 public immutable fab;
    IVerifiedFabXVote public immutable fabx;
    address public immutable participation;
    address public immutable expectedPayee;
    uint256 public immutable fixedProjectId;

    event VoterAccountCreated(address indexed owner, address indexed account, uint256 indexed epoch, uint256 amount);

    error OnlyParticipation();
    error InvalidConfig();
    error PayeeMismatch(address actual);
    error InvalidEpoch();

    constructor(
        IERC20 fab_,
        IVerifiedFabXVote fabx_,
        address participation_,
        address expectedPayee_,
        uint256 fixedProjectId_
    ) {
        if (address(fab_) == address(0) || address(fabx_) == address(0) || participation_ == address(0) ||
            expectedPayee_ == address(0) || fixedProjectId_ == 0) revert InvalidConfig();
        fab = fab_;
        fabx = fabx_;
        participation = participation_;
        expectedPayee = expectedPayee_;
        fixedProjectId = fixedProjectId_;
    }

    function currentEpoch() public view returns (uint256) {
        return fabx.weekOf(block.timestamp);
    }

    function _payeeOnFile() private view returns (address payee) {
        (bool ok, bytes memory data) = address(fabx).staticcall(abi.encodeWithSelector(VERIFIED_SEL_APP, fixedProjectId));
        if (!ok) revert PayeeMismatch(address(0));
        (, , payee) = abi.decode(data, (string, string, address));
    }

    function voteForProject(address owner, uint256 fabAmount, uint256 projectId)
        external
        returns (uint256 epoch, uint256 acceptedVotes)
    {
        if (msg.sender != participation) revert OnlyParticipation();
        if (owner == address(0) || fabAmount == 0 || projectId != fixedProjectId) revert InvalidConfig();
        epoch = currentEpoch();
        address recipient = fabx.weeklyRecipient(epoch, fixedProjectId);
        if (recipient != address(0) && recipient != expectedPayee) revert PayeeMismatch(recipient);
        if (recipient == address(0)) {
            address onFile = _payeeOnFile();
            if (onFile != expectedPayee) revert PayeeMismatch(onFile);
        }

        VerifiedFabXVoterAccount account = new VerifiedFabXVoterAccount(
            fab, fabx, fixedProjectId, owner, address(this), epoch
        );
        fab.safeTransfer(address(account), fabAmount);
        acceptedVotes = account.voteOnce(fabAmount);
        if (acceptedVotes != fabAmount) revert InvalidEpoch();
        emit VoterAccountCreated(owner, address(account), epoch, fabAmount);
    }
}
