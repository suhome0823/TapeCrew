// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// Fab X ecosystem vote contract (X Layer 0x07bAF08Da509eBaE6C34136c2eEF38c64BC608C7). Its source
/// is not public. Functions whose names are unknown are called by selector; every selector was
/// read from the bytecode and checked against the real contract on a local fork.
interface IFabXVote {
    function deposit(uint256 amount) external;
    function withdraw(uint256 amount) external;
    function vote(uint256 app, uint256 amount, uint256 week) external;
    function weekOf(uint256 time) external view returns (uint256);
    function stake(address who) external view returns (uint256);
    function withdrawable(address who) external view returns (uint256);
    function settleWeek() external;
    function nextWeek() external view returns (uint256);
    function votes(uint256 week, uint256 app) external view returns (uint256);
    function weeklyRecipient(uint256 week, uint256 app) external view returns (address);
    function weeksData(uint256 week) external view returns (uint256 votes_, uint256 reward, uint256 paidFab, uint256 x);
}

bytes4 constant SEL_USED = 0x422616d3;  // (week, wallet) -> votes this wallet has used in that week
bytes4 constant SEL_APP = 0x61acc37e;   // (app) -> (string name, string url, address payee)
bytes4 constant SEL_PAID = 0xa54ab457;  // (week, app) -> bool, already paid out
bytes4 constant SEL_PAY = 0xef48eee6;   // (week, app): pay that app for a closed week, open to anyone
bytes4 constant SEL_FAB = 0xd27e6fed;   // () -> FAB token

interface IRegister { function register(uint256[] calldata tokenIds) external; }
interface IVoteBook {
    function noteVotes(uint256 week, uint256 amount) external;
    function active() external view returns (bool);
}

/// One small account per participant; the only code of ours that ever has a participant's FAB. It can
/// do two things with it: put it into Fab X and vote for our app, and give it back to its owner.
/// Fab X records votes per wallet per week, but not which app they went to; since this account
/// cannot vote for anyone else, its used votes are provably votes for us.
contract VoterAccount {
    using SafeERC20 for IERC20;

    /// Others may cast only this long after a week began, so an owner who wants to leave always
    /// has a quiet day at the start of each week to switch autoVote off.
    uint256 public constant CAST_DELAY = 1 days;

    IFabXVote public immutable fabx;
    IERC20 public immutable fab;
    uint256 public immutable appId;
    address public immutable owner;
    IVoteBook public immutable book; // the adapter that opened this account; adds up our votes per week
    bool public autoVote;
    bool public leaving; // the owner has asked for the FAB back: anyone may send it to the owner once it is unlocked

    event Deposited(uint256 amount);
    event Withdrawn(uint256 amount);
    event Rescued(address token, uint256 amount);
    event AutoVote(bool on);
    event Leaving(bool on);

    modifier onlyOwner() { require(msg.sender == owner, "owner"); _; }

    /// Made by the adapter's open(). The only allowance: Fab X may take FAB from here, which it does
    /// only when this account itself deposits.
    constructor(IFabXVote fabx_, IERC20 fab_, uint256 appId_, address owner_, bool autoVote_) {
        fabx = fabx_; fab = fab_; appId = appId_; owner = owner_; autoVote = autoVote_; book = IVoteBook(msg.sender);
        fab_.forceApprove(address(fabx_), type(uint256).max);
        emit AutoVote(autoVote_);
    }

    /// Owner: takes FAB from the owner's wallet (approved before), puts it into Fab X, votes with it.
    function depositAndVote(uint256 amount) external onlyOwner {
        _stay();
        fab.safeTransferFrom(msg.sender, address(this), amount);
        fabx.deposit(amount);
        emit Deposited(amount);
        _cast();
    }

    /// Fab X votes last one week, so they have to be cast again every week. The owner can do it any
    /// time. Anyone else only while autoVote is on, only after CAST_DELAY, and only while the income
    /// of the vote would come to us. (If that cannot be read, it reverts too: no vote.) It fails for an
    /// owner who has nothing left to vote with, so that nobody believes to have voted.
    function cast() external {
        if (msg.sender == owner) {
            _stay();
            require(_cast() > 0, "no votes left");
        } else {
            require(autoVote, "owner");
            require(fabx.weekOf(block.timestamp - CAST_DELAY) == fabx.weekOf(block.timestamp), "early");
            require(book.active(), "stopped");
            _cast();
        }
    }

    /// Owner: may others cast this account's votes again each week? Off is not a request to leave.
    function setAutoVote(bool on) external onlyOwner { if (on) _stay(); autoVote = on; emit AutoVote(on); }

    /// Owner, one signature: ends automatic votes, and the FAB comes back to the owner's wallet when Fab X
    /// unlocks it, sent by anyone. An owner who deposits, votes or turns autoVote on takes this back.
    function leave() external onlyOwner {
        autoVote = false; leaving = true;
        emit AutoVote(false); emit Leaving(true);
    }

    /// Anyone, but only after leave(): all that Fab X has unlocked goes to the owner. It asks none of our
    /// other contracts. The request stays open, for a part that is unlocked later.
    function sendBack() external {
        require(leaving, "owner");
        uint256 amount = fabx.withdrawable(address(this));
        require(amount > 0, "locked");
        fabx.withdraw(amount);
        fab.safeTransfer(owner, fab.balanceOf(address(this)));
        emit Withdrawn(amount);
    }

    function _stay() private { if (leaving) { leaving = false; emit Leaving(false); } }

    /// Owner: out of Fab X and back to the owner's wallet. Fab X's own lock applies: until the end of
    /// the week after the last vote.
    function withdraw(uint256 amount) external onlyOwner {
        fabx.withdraw(amount);
        fab.safeTransfer(owner, fab.balanceOf(address(this)));
        emit Withdrawn(amount);
    }

    /// Owner: a token that lies in this account itself, an airdrop for example.
    function rescue(IERC20 token) external onlyOwner {
        uint256 amount = token.balanceOf(address(this));
        token.safeTransfer(owner, amount);
        emit Rescued(address(token), amount);
    }

    /// Votes this account has cast in a Fab X week.
    function usedIn(uint256 week) public view returns (uint256) {
        (bool ok, bytes memory d) = address(fabx).staticcall(abi.encodeWithSelector(SEL_USED, week, address(this)));
        require(ok && d.length >= 32, "used");
        return abi.decode(d, (uint256));
    }

    /// Votes with everything not voted yet this week, and tells how much that was.
    function _cast() private returns (uint256 free) {
        uint256 w = fabx.weekOf(block.timestamp);
        uint256 used = usedIn(w);
        free = fabx.stake(address(this)) - used;
        if (free == 0) return 0;
        fabx.vote(appId, free, w);
        book.noteVotes(w, usedIn(w) - used); // what Fab X has really counted; withdraw() does not depend on this
    }
}

/// Contract that holds our circuit NFT (CircuitHolder.sol), as seen from here.
interface ICircuitHolder {
    function account() external view returns (address);    // the NFT's token account, TapeOut's present type
    function oldAccount() external view returns (address); // its token account of the older Fab X type
    function since() external view returns (uint256);      // holding the NFT since then, 0 = not
    function works(address account) external view returns (bool); // that account has been shown to obey the holder contract
    function prove(address account) external payable;            // shows it, or reverts; the caller sends the account's fee
    function forward(address account) external payable returns (uint256); // all FAB of that account goes to the splitter
}

/// Connects FabSplitterV2 to the Fab X vote contract and keeps the list of participants. It never
/// has any FAB. The deployer can do one thing once: bindApp. Fab X may pay our app directly to the
/// splitter, or to one of the circuit NFT's two token accounts, from where the holder contract passes
/// it on. Any other payee is somebody else's: such a week never counts as money for us.
contract FabXAdapterV2 {
    IFabXVote public immutable fabx;
    IERC20 public immutable fab;
    address public immutable payee;         // the splitter; fixed before it is deployed, checked by it
    ICircuitHolder public immutable holder; // fixed before it is deployed, checked by it
    uint256 public immutable firstWeek;     // Fab X week number of the splitter's week 0
    address public immutable deployer;
    uint256 public appId;                   // our number on the Fab X board, filled in once after listing
    bool public bound;
    mapping(address => VoterAccount) public accountOf;
    address[] public wallets;
    mapping(uint256 => uint256) public oursIn; // Fab X week => votes cast through accounts opened here

    event AppBound(uint256 appId);
    event Opened(address indexed wallet, address account);
    event Voted(address indexed wallet, uint256 indexed week, uint256 amount);

    /// @param payee_ future address of the splitter
    /// @param holder_ future address of the holder contract
    /// @param firstWeek_ Fab X number of the week that is week 0 here
    constructor(IFabXVote fabx_, IERC20 fab_, address payee_, ICircuitHolder holder_, uint256 firstWeek_) {
        (bool ok, bytes memory d) = address(fabx_).staticcall(abi.encodeWithSelector(SEL_FAB));
        require(ok && d.length >= 32 && abi.decode(d, (address)) == address(fab_), "fab");
        fabx = fabx_; fab = fab_; payee = payee_; holder = holder_; firstWeek = firstWeek_; deployer = msg.sender;
    }

    /// Our number is only known once Fab X's admin has listed us. It is filled in once, and only if
    /// Fab X's own record for that number pays our splitter or one of our circuit NFT's accounts. For
    /// an account, the holder contract must have the NFT already, and shows once more that the
    /// account obeys it; the fee for that is sent along.
    function bindApp(uint256 id) external payable {
        require(msg.sender == deployer && !bound, "bind");
        address onFile = _payeeOnFile(id);
        require(onFile == payee || _isAccount(onFile), "record");
        appId = id; bound = true;
        if (onFile != payee) holder.prove{value: msg.value}(onFile);
        else require(msg.value == 0, "value");
        emit AppBound(id);
    }

    /// Whom Fab X's board names now as payee of an app. Counts from the next first vote of a week on.
    function _payeeOnFile(uint256 id) private view returns (address to) {
        (bool ok, bytes memory d) = address(fabx).staticcall(abi.encodeWithSelector(SEL_APP, id));
        require(ok, "no app");
        (,, to) = abi.decode(d, (string, string, address));
    }

    /// True while the income of a vote cast now would come to us: the payee of the running week, or, if
    /// nobody has voted for us in it yet, the one on the board, is the splitter, or an account of our
    /// circuit NFT that obeys the holder contract. Only votes cast by others depend on this.
    function active() external view returns (bool) {
        address to = fabx.weeklyRecipient(fabx.weekOf(block.timestamp), appId);
        if (to == address(0)) to = _payeeOnFile(appId);
        return to == payee || (_isAccount(to) && holder.since() != 0 && holder.works(to));
    }

    function _isAccount(address a) private view returns (bool) { return a == holder.account() || a == holder.oldAccount(); }

    // ---------- participants ----------

    /// `autoVote`: true lets anyone (our helper program) cast this account's votes again each week.
    /// `tokenIds`: the person's TapeCode-Test1 NFTs, recorded in the same step; may be empty.
    function open(bool autoVote, uint256[] calldata tokenIds) external returns (VoterAccount a) {
        require(bound && fabx.weekOf(block.timestamp) >= firstWeek, "not open"); // earlier votes would earn nothing here
        require(address(accountOf[msg.sender]) == address(0), "exists");
        a = new VoterAccount(fabx, fab, appId, msg.sender, autoVote);
        accountOf[msg.sender] = a;
        wallets.push(msg.sender);
        emit Opened(msg.sender, address(a));
        if (tokenIds.length > 0) IRegister(payee).register(tokenIds);
    }

    /// How many accounts have been opened; wallets(0) to wallets(walletCount() - 1) are their owners.
    function walletCount() external view returns (uint256) { return wallets.length; }
    /// Fab X week number of a time.
    function weekOf(uint256 t) external view returns (uint256) { return fabx.weekOf(t); }

    /// Vote again for this week, for everybody who left autoVote on. Anyone can call, from
    /// CAST_DELAY after the week began.
    function castMany(address[] calldata list) external {
        for (uint256 i; i < list.length; ++i) {
            require(gasleft() > 400_000, "gas"); // or a vote inside could fail unnoticed for lack of gas
            VoterAccount a = accountOf[list[i]];
            if (address(a) != address(0)) { try a.cast() {} catch {} } // one that cannot vote now does not hold up the others
        }
    }

    /// Sends the FAB back to everybody who has asked for it with leave() and whose lock is over. Anyone can call.
    function sendBackMany(address[] calldata list) external {
        for (uint256 i; i < list.length; ++i) {
            require(gasleft() > 400_000, "gas");
            VoterAccount a = accountOf[list[i]];
            if (address(a) != address(0)) { try a.sendBack() {} catch {} } // still locked, or not asked for
        }
    }

    /// Called by an account opened here, right after it voted. It can vote for our app only, and only
    /// that way, so the sum is exact.
    function noteVotes(uint256 week, uint256 amount) external {
        address wallet = VoterAccount(msg.sender).owner();
        require(address(accountOf[wallet]) == msg.sender, "account");
        oursIn[week] += amount;
        emit Voted(wallet, week, amount);
    }

    /// Votes for us in that week through this person's account. Fab X counts a vote for the whole
    /// week, whenever it was cast, and keeps the number for good.
    function votesBy(address person, uint256 epoch) external view returns (uint256) {
        VoterAccount a = accountOf[person];
        return address(a) == address(0) ? 0 : a.usedIn(firstWeek + epoch);
    }

    /// all: every vote for our app in that week, also those cast on Fab X's own site.
    function weekVotes(uint256 epoch) external view returns (uint256 all, uint256 ours) {
        require(bound, "unbound");
        return (fabx.votes(firstWeek + epoch, appId), oursIn[firstWeek + epoch]);
    }

    // ---------- money ----------

    /// Has Fab X close these weeks and pay our app for them, then has the holder contract pass on what
    /// went to the NFT's accounts. Anyone can do each of these steps; what fails is tried next time.
    function pull(uint256 from, uint256 to) external {
        if (!bound) return;
        bool closed = true;
        for (uint256 w = firstWeek + from; closed && w <= firstWeek + to; ++w) {
            while (closed && fabx.nextWeek() <= w) { _enoughGas(); try fabx.settleWeek() {} catch { closed = false; } }
            _enoughGas();
            (bool ok, ) = address(fabx).call(abi.encodeWithSelector(SEL_PAY, w, appId)); ok; // ignored: it is refused if nothing is due or it is paid already
        }
        if (holder.since() != 0) { _forward(holder.account()); _forward(holder.oldAccount()); }
    }

    function _forward(address from) private {
        if (fab.balanceOf(from) == 0) return;
        _enoughGas();
        try holder.forward(from) {} catch {} // fails without OKB for the account's fee: the money waits there
    }

    /// Without this, a wallet's gas estimate can be so low that a step inside fails unnoticed.
    function _enoughGas() private view { require(gasleft() > 600_000, "gas"); }

    /// done: Fab X has nothing more to do for that week. amount: what it has paid for it to the
    /// splitter or to an account that only we command. Before bindApp there is no answer, so settle()
    /// has to wait.
    function dueOf(uint256 epoch) external view returns (bool done, uint256 amount) {
        require(bound, "unbound");
        uint256 w = firstWeek + epoch;
        if (fabx.nextWeek() <= w) return (false, 0);
        // The payee is fixed by Fab X at the first vote of a week. If it was not us, that week's
        // money is gone to somebody else and must never be counted as owed to us. The same goes for
        // an account if the NFT was not with us before the week was over.
        address to = fabx.weeklyRecipient(w, appId);
        if (to != payee) {
            uint256 since = holder.since();
            if (!_isAccount(to) || since == 0 || fabx.weekOf(since) > w) return (true, 0);
        }
        (uint256 all, uint256 reward,,) = fabx.weeksData(w);
        if (all > 0) amount = Math.mulDiv(reward, fabx.votes(w, appId), all);
        if (amount == 0) return (true, 0);
        (bool ok, bytes memory d) = address(fabx).staticcall(abi.encodeWithSelector(SEL_PAID, w, appId));
        require(ok && d.length >= 32, "paid");
        // Not paid yet, or paid into an account of ours that has not been shown to obey us: the week
        // stays open, so that its money still goes to its own people once it can be moved.
        if (abi.decode(d, (uint256)) == 0 || (to != payee && !holder.works(to))) return (false, 0);
        return (true, amount);
    }
}
