// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";

/// The public registry with which every NFT's token accounts are made (ERC-6551).
interface IRegistry {
    function account(address impl, bytes32 salt, uint256 chainId, address nft, uint256 id) external view returns (address);
}
/// The circuit NFT's own token account (ERC-6551).
interface ITokenAccount {
    function execute(address to, uint256 value, bytes calldata data, uint8 op) external payable returns (bytes memory);
    function state() external view returns (uint256); // goes up with every execute
}
/// TapeOut's website storage and activation contracts; both only listen to the NFT's holder.
interface ISiteStore { function setOperator(address container, address op, uint256 ttl) external; }
interface ISiteName { function bind(string calldata name, address container, uint256 months) external payable; }
interface ISplitter {
    function settle() external;
    function currentEpoch() external view returns (uint256);
    function firstOpen() external view returns (uint256); // all weeks before this one are finished
}
interface IAdapter {
    function holder() external view returns (address);
    function payee() external view returns (address);
    function bound() external view returns (bool);
}

/// Holds our circuit NFT, so that FAB which Fab X pays into one of the NFT's two token accounts can
/// only go to the splitter. Anyone can pass it on. The manager can let a wallet edit the website and renew its
/// activation, but can never touch the FAB. Taking the NFT back is announced four weeks ahead.
/// Needs a little OKB of its own: the token accounts charge a fee per action. Anyone can send some.
contract CircuitHolder {
    uint256 public constant EXIT_DELAY = 28 days;
    uint256 public constant EXIT_WINDOW = 14 days; // an announcement not used by then has lapsed
    uint256 public constant LATE_EXIT = 150 days; // on top, when Fab X can no longer finish its weeks
    uint256 public constant FREE_FROM = 1e8; // below 1 FAB the caller pays the fee, so dust cannot drain us
    bytes4 private constant FEE_ERROR = 0xafd49700; // (sent, needed), the token account's own error

    IERC20 public immutable fab;
    IERC721 public immutable nft;
    uint256 public immutable tokenId;
    address public immutable account;    // the NFT's token account, TapeOut's present type; the website is here
    address public immutable oldAccount; // its token account of the older Fab X type; often does not exist yet
    IAdapter public immutable adapter;
    address public immutable splitter;
    ISiteStore public immutable siteStore;
    ISiteName public immutable siteName;

    address public immutable manager;
    uint256 public since;  // when this contract began to hold the NFT; 0 before that and after exit
    mapping(address => bool) public works; // accounts that have been shown to obey this contract
    uint256 public exitAt; // earliest time of an announced exit, 0 = none announced

    event Started();
    event Proven(address indexed account);
    event Forwarded(address indexed from, uint256 amount, uint256 fee);
    event EditorSet(address editor, uint256 ttl);
    event Renewed(string name, uint256 months);
    event ExitAnnounced(uint256 at);
    event Exited(address to);

    error NotManager();
    error Wrong();
    error TooSoon();
    error Lapsed();
    error AccountUsed();
    error NeedsOkb(uint256 fee);
    error MoneyLeft();

    modifier onlyManager() { if (msg.sender != manager) revert NotManager(); _; }

    /// @param nft_ TapeOut's circuit collection (FAB-Genesis), with `tokenId_` our circuit
    /// @param impl_ code of the present account type, `oldImpl_` of the older one; both at salt 0
    /// @param manager_ for good; a wallet or a multi-signature contract
    constructor(
        IERC20 fab_, IERC721 nft_, uint256 tokenId_, IRegistry registry_, address impl_, address oldImpl_,
        IAdapter adapter_, address splitter_, ISiteStore siteStore_, ISiteName siteName_, address manager_
    ) {
        account = registry_.account(impl_, 0, block.chainid, address(nft_), tokenId_);
        oldAccount = registry_.account(oldImpl_, 0, block.chainid, address(nft_), tokenId_);
        if (account.code.length == 0) revert Wrong(); // the website's container must have been opened
        if (adapter_.holder() != address(this) || adapter_.payee() != splitter_) revert Wrong();
        if (manager_ == address(0) || address(siteStore_).code.length == 0 || address(siteName_).code.length == 0) revert Wrong();
        fab = fab_; nft = nft_; tokenId = tokenId_; adapter = adapter_; splitter = splitter_;
        siteStore = siteStore_; siteName = siteName_; manager = manager_;
    }

    /// OKB for the accounts' fees, from anybody.
    receive() external payable {}

    /// So that the NFT can also be sent with safeTransferFrom.
    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) { return this.onERC721Received.selector; }

    /// After the NFT has been sent here; anyone can call. The accounts must never have acted before:
    /// a former holder could otherwise have given somebody an allowance over their FAB. The caller
    /// sends each account's fee for the proof; whatever else is sent along stays here for later fees.
    function start() external payable {
        if (since != 0 || nft.ownerOf(tokenId) != address(this)) revert Wrong();
        if (ITokenAccount(account).state() != 0) revert AccountUsed();
        if (oldAccount.code.length != 0 && ITokenAccount(oldAccount).state() != 0) revert AccountUsed();
        since = block.timestamp;
        _prove(account);
        // The older account too, if it is there and answers. If not, prove() can be called later.
        if (oldAccount.code.length != 0) {
            try this.prove{value: address(this).balance}(oldAccount) {} catch {} // not needed to start
        }
        emit Started();
    }

    /// One real action, a transfer of 0 FAB, shows that an account obeys us. It refuses, for example,
    /// while the NFT is listed on TapeOut's market, or if it was never opened with TapeOut. Anyone can
    /// call and sends the fee; needed for the older account only if Fab X pays there.
    function prove(address which) external payable {
        if (since == 0 || (which != account && which != oldAccount) || which.code.length == 0) revert Wrong();
        _prove(which);
    }

    function _prove(address which) private {
        _send(which, 0, msg.value);
        _works(which);
    }

    function _works(address which) private {
        if (works[which]) return;
        works[which] = true;
        emit Proven(which);
    }

    /// Everything in `from`, one of the two accounts, goes to the splitter. Anyone can call, any time.
    /// From 1 FAB on, this contract pays the account's fee; otherwise the caller sends it along.
    function forward(address from) external payable returns (uint256 amount) {
        if (since == 0 || (from != account && from != oldAccount)) revert Wrong(); // not before start(): it refuses an account that has acted
        amount = fab.balanceOf(from);
        if (amount == 0) return 0;
        if (from.code.length == 0) revert Wrong(); // never opened: FAB sent there cannot be moved
        uint256 fee = _send(from, amount, amount < FREE_FROM ? msg.value : address(this).balance);
        if (fab.balanceOf(from) != 0) revert MoneyLeft();
        _works(from);
        emit Forwarded(from, amount, fee);
    }

    /// Makes the account send FAB to the splitter, and pays the fee it asks for out of `budget`.
    function _send(address from, uint256 amount, uint256 budget) private returns (uint256 fee) {
        bytes memory data = abi.encodeCall(IERC20.transfer, (splitter, amount));
        // Ask with no fee first; the account answers how much it wants.
        try ITokenAccount(from).execute(address(fab), 0, data, 0) {} catch (bytes memory err) {
            if (err.length != 68 || bytes4(err) != FEE_ERROR) revert Wrong();
            assembly { fee := mload(add(err, 68)) } // the error's second value, after 32 bytes length, 4 bytes name, 32 bytes `sent`
            if (fee == 0 || fee > budget) revert NeedsOkb(fee);
            ITokenAccount(from).execute{value: fee}(address(fab), 0, data, 0);
        }
    }

    // ---------- website ----------

    /// Lets `editor` change the website's files for `ttl` seconds. No other power.
    function setEditor(address editor, uint256 ttl) external onlyManager {
        siteStore.setOperator(account, editor, ttl);
        emit EditorSet(editor, ttl);
    }

    /// Activation or renewal; the caller pays TapeOut's fee, if any.
    function renew(string calldata name, uint256 months) external payable onlyManager {
        siteName.bind{value: msg.value}(name, account, months);
        emit Renewed(name, months);
    }

    // ---------- taking the NFT back ----------

    /// Not used within EXIT_WINDOW after that time, it has lapsed. Announcing again starts over.
    function announceExit() external onlyManager { exitAt = block.timestamp + EXIT_DELAY; emit ExitAnnounced(exitAt); }

    /// Gives the NFT back, within EXIT_WINDOW after the announced time. First all FAB in the accounts
    /// is passed on, and every finished week must be paid and booked. If that is still not possible
    /// 150 days later, because Fab X or the token accounts have stopped working, the NFT goes back
    /// all the same (again within EXIT_WINDOW), with whatever lies in its accounts. What Fab X pays
    /// into them afterwards, for the running week too, is in the hands of whoever then holds the NFT;
    /// that is why it is announced four weeks ahead. An NFT that has been here cannot be started again.
    function exit(address to) external onlyManager {
        if (exitAt == 0 || block.timestamp < exitAt) revert TooSoon();
        bool late = block.timestamp >= exitAt + LATE_EXIT;
        if (block.timestamp >= exitAt + EXIT_WINDOW + (late ? LATE_EXIT : 0)) revert Lapsed();
        if (since != 0) {
            if (late) { try this.passOnAll{value: address(this).balance}() {} catch {} } // as far as it works
            else this.passOnAll{value: address(this).balance}();
        }
        since = 0; exitAt = 0;
        nft.transferFrom(address(this), to, tokenId);
        (bool ok, ) = to.call{value: address(this).balance}(""); ok; // the OKB left over goes along; if `to` refuses it, it stays here
        emit Exited(to);
    }

    /// Only for exit(), as a call of its own so that it can fail as a whole.
    function passOnAll() external payable {
        if (msg.sender != address(this)) revert Wrong();
        this.forward{value: address(this).balance}(account);
        // FAB in an older account that never obeyed is out of everybody's reach and must not hold this up.
        try this.forward{value: address(this).balance}(oldAccount) {} catch { if (works[oldAccount]) revert MoneyLeft(); }
        if (!adapter.bound()) return; // never on the board: nothing to book
        ISplitter(splitter).settle();
        if (ISplitter(splitter).firstOpen() != ISplitter(splitter).currentEpoch() || fab.balanceOf(account) != 0) revert MoneyLeft();
    }
}
