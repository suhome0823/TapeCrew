// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// FabXAdapterV2, as seen from here.
interface IFabXSource {
    function fab() external view returns (address);
    function payee() external view returns (address);
    function firstWeek() external view returns (uint256);
    function weekOf(uint256 time) external view returns (uint256);
    /// The person's voter account, 0 if there is none.
    function accountOf(address person) external view returns (address);
    /// Votes this person cast for our app in that week through our entrance.
    function votesBy(address person, uint256 epoch) external view returns (uint256);
    /// all: every vote for our app in that week. ours: those cast through our entrance.
    function weekVotes(uint256 epoch) external view returns (uint256 all, uint256 ours);
    /// Fetches the money of these weeks from Fab X, as far as it can be had now.
    function pull(uint256 from, uint256 to) external;
    /// done: Fab X has nothing more to do for that week. amount: what it has paid for it.
    function dueOf(uint256 epoch) external view returns (bool done, uint256 amount);
}

/// Splits the FAB that Fab X pays our app every week. At first 90% goes to the voters, 5% to the
/// ecosystem wallet, and operations get the rest. 1 FAB = 1 vote, every vote for our app earns the same:
///   votes through our entrance, up to the cap -> the wallet that voted
///   votes above it, and votes cast on Fab X's own site -> operations
///   cap = 10 FAB x the NAND gates of the NFTs recorded for the wallet, but at least 100 FAB: that is
///   the cap of a wallet without an NFT
/// These numbers are the rule. The manager can change them for later weeks, and add another NFT
/// collection: announced here in full at least 14 days ahead, from the start of a week on. A week that
/// has begun keeps its rule for ever, no matter when it is paid. The manager can do nothing else here.
/// What no rule can change: FAB only ever leaves to a wallet that voted, for its own votes, and to the
/// ops and eco addresses, and a vote never earns more than its share among ALL votes for our app. The
/// ops and eco wallets are moved only by themselves. No principal is ever here.
/// Nobody has to confirm or claim anything. Settling, paying and recording are open to everybody;
/// there is no deadline, and it makes no difference who calls, when, or in which order.
contract FabSplitterV2 is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant EPOCH = 7 days;
    uint256 public constant NOTICE = 14 days; // a new rule counts from the first week that begins this long after its announcement
    uint256 public constant ALL = 10_000; // shares are given in parts of this
    uint256 public constant MOST_PER_GATE = 1_000_000; // whole FAB; with MOST_BASE it keeps every sum here far from an overflow
    uint256 public constant MOST_BASE = 100_000_000; // whole FAB, far more than there are
    uint256 private constant ASK = 200_000; // gas for one question to an NFT collection, 60 times what TapeCode-Test1 needs
    uint256 public constant LEAST = 1; // of ALL, the least the voters' share can be set to
    uint256 public constant KEEP = 52; // settle() looks at no more than the latest 52 weeks
    uint256 public constant TABLE_IDS = 10_002; // ids 0..10001 are in the first gate table

    /// Counts from week `from` on, until the next one. voters, eco: parts of ALL; operations get what is
    /// left. perGate, base: FAB with 8 decimals, the cap is the larger of gates x perGate and base.
    struct Rule { uint48 from; uint16 voters; uint16 eco; uint64 perGate; uint64 base; }
    /// NFTs and the contract code holding their gate counts. The set that came with rule k has the
    /// numbers k x 2^128 + token id here. The first one, TapeCode-Test1, simply its token ids.
    struct Set { IERC721 nft; address gateTable; }
    /// An NFT counts for `holder` from week `from` on, and in the week before that for `prev`. `gates` is
    /// noted when it is first recorded, so that the same number is taken away as was added.
    struct Nft { address holder; uint48 from; uint16 gates; address prev; }
    /// A wallet has `gates` from week `from` on, until its next entry.
    struct Gates { uint48 from; uint208 gates; }

    IERC20 public immutable fab;
    IERC721 public immutable nft;     // TapeCode-Test1
    IFabXSource public immutable source;
    address public immutable gateTable; // contract code holding the gate count per NFT, cannot change
    address public immutable manager; // can announce and cancel rules, nothing else
    uint256 public immutable genesis;   // start of week 0

    address public ops; // the project's wallet for operations: everything not paid elsewhere
    address public eco; // the project's wallet for the ecosystem
    address public nextOps; // named by ops, takes over when it accepts
    address public nextEco;
    Rule[] public rules; // in the order of their weeks; the last one may not have begun yet
    mapping(uint256 => Set) public sets; // number of a rule => the NFTs that came with it, if any

    mapping(uint256 => Nft) private _nft;
    mapping(address => Gates[]) private _gates;
    mapping(uint256 => uint256) public rewardOf;  // week => the voters' share, set by settle()
    mapping(uint256 => uint256) public votesOf;   // week => all votes for our app; 0 = not settled, or nothing came
    mapping(uint256 => uint256) public outsideOf; // of these, cast on Fab X's own site
    mapping(uint256 => mapping(address => bool)) public isPaid;
    mapping(uint256 => mapping(address => uint256)) public paidOf; // FAB the wallet got for that week
    uint256 public reserved;  // of all rewardOf, still here
    uint256 public firstOpen; // all weeks before this one are finished

    event RuleAnnounced(uint256 indexed number, uint256 fromEpoch, uint256 voters, uint256 eco, uint256 perGate, uint256 base, address nft, address gateTable);
    event RuleCancelled(uint256 indexed number);
    event WalletNamed(bool indexed isEco, address next);
    event WalletChanged(bool indexed isEco, address wallet);
    event Recorded(uint256 indexed tokenId, address indexed holder, uint256 fromEpoch);
    event Settled(uint256 indexed epoch, uint256 incoming, uint256 toOps, uint256 toEco);
    event Paid(uint256 indexed epoch, address indexed wallet, uint256 votes, uint256 counted, uint256 toWallet, uint256 toOps);

    error BadInput();
    error TooEarly();
    error NoGates(uint256 tokenId);
    error NotYours();

    /// @param nft_ the TapeCode-Test1 collection
    /// @param source_ the adapter, deployed just before with this contract's future address as payee
    /// @param gateTable_ GateTable.sol
    /// @param ops_ gets operations' part, until it names another wallet itself
    /// @param eco_ gets the ecosystem's part, until it names another wallet itself; not the same as ops_
    /// @param manager_ for good; the same wallet or multi-signature contract as in CircuitHolder
    /// @param genesis_ start of week 0, a Monday 00:00 UTC that is also the start of a Fab X week
    constructor(IERC20 fab_, IERC721 nft_, IFabXSource source_, address gateTable_, address ops_, address eco_, address manager_, uint256 genesis_) {
        if (ops_ == eco_ || manager_ == address(0)) revert BadInput();
        address[6] memory bad = [address(0), address(this), address(fab_), address(nft_), address(source_), gateTable_];
        for (uint256 i; i < 6; ++i) if (ops_ == bad[i] || eco_ == bad[i]) revert BadInput();
        if (address(nft_).code.length == 0 || gateTable_.code.length != 1 + 2 * TABLE_IDS) revert BadInput();
        // Wired to the right token, paid to this very address, and our weeks are Fab X's weeks.
        uint256 w = source_.firstWeek();
        if (source_.fab() != address(fab_) || source_.payee() != address(this)) revert BadInput();
        if (source_.weekOf(genesis_ - 1) != w - 1 || source_.weekOf(genesis_) != w) revert BadInput();
        if (source_.weekOf(genesis_ + EPOCH - 1) != w || source_.weekOf(genesis_ + EPOCH) != w + 1) revert BadInput();
        fab = fab_; nft = nft_; source = source_; gateTable = gateTable_; ops = ops_; eco = eco_; manager = manager_; genesis = genesis_;
        _add(Rule(0, 9_000, 500, 10e8, 100e8), Set(IERC721(address(0)), address(0))); // the smallest NFT, 100 gates, gives 1,000 FAB
    }

    /// Number of the running week; also 0 before week 0 begins.
    function currentEpoch() public view returns (uint256) {
        return block.timestamp < genesis ? 0 : (block.timestamp - genesis) / EPOCH;
    }

    // ---------- 0. the rule, and who gets the project's part ----------

    /// The manager announces a rule in full. It replaces one that has not begun yet, and the notice
    /// starts anew. It then begins by itself. Everybody can read it here at once, and has 14 days or more to
    /// switch automatic votes off.
    /// @param voters the voters' share in parts of ALL
    /// @param eco_ the ecosystem wallet's share in parts of ALL; operations get what is left
    /// @param perGate whole FAB per NAND gate that can earn
    /// @param base whole FAB, the cap of a wallet without an NFT
    /// @param nft_ another NFT collection that counts from then on, for good, besides those before; 0 = none
    /// @param gateTable_ its gate counts, in the form of GateTable.sol; 0 if nft_ is 0
    function announce(uint16 voters, uint16 eco_, uint64 perGate, uint64 base, IERC721 nft_, address gateTable_) external {
        if (msg.sender != manager) revert NotYours();
        if (voters < LEAST || uint256(voters) + eco_ > ALL || perGate > MOST_PER_GATE || base > MOST_BASE) revert BadInput();
        if (_waiting()) _drop();
        if (address(nft_) != address(0) || gateTable_ != address(0)) _check(nft_, gateTable_);
        uint256 t = block.timestamp + NOTICE;
        uint256 e = t <= genesis ? 1 : (t - genesis + EPOCH - 1) / EPOCH; // the first week that begins at t or later; week 0 keeps the first rule
        _add(Rule(uint48(e), voters, eco_, perGate * 1e8, base * 1e8), Set(nft_, gateTable_));
    }

    /// A collection comes in once and stays. Only register() ever asks it anything: settling, paying and
    /// voting don't touch it. Its table is only read, never run.
    function _check(IERC721 nft_, address table) private view {
        address a = address(nft_);
        if (a.code.length == 0 || a == address(this) || a == address(fab) || a == address(source) || nft_ == nft) revert BadInput();
        for (uint256 k = rules.length; k > 0; --k) if (sets[k - 1].nft == nft_) revert BadInput();
        // Code that begins with 0 does nothing when called, so it can never change or remove itself.
        if (table.code.length < 3 || table.code.length % 2 == 0 || table.code[0] != 0) revert BadInput();
    }

    /// The manager takes back a rule that has not begun yet.
    function cancel() external {
        if (msg.sender != manager || !_waiting()) revert NotYours();
        _drop();
    }

    function _waiting() private view returns (bool) { return rules[rules.length - 1].from > currentEpoch(); }

    function _drop() private {
        uint256 k = rules.length - 1;
        rules.pop();
        delete sets[k];
        emit RuleCancelled(k);
    }

    function _add(Rule memory r, Set memory s) private {
        uint256 k = rules.length;
        rules.push(r);
        if (s.gateTable != address(0)) sets[k] = s;
        emit RuleAnnounced(k, r.from, r.voters, r.eco, r.perGate, r.base, address(s.nft), s.gateTable);
    }

    /// Number of rules so far, one that has not begun yet included.
    function ruleCount() external view returns (uint256) { return rules.length; }

    /// The rule of week `e`. Final once that week has begun.
    function ruleOf(uint256 e) public view returns (Rule memory r) {
        for (uint256 k = rules.length; k > 0; --k) { r = rules[k - 1]; if (r.from <= e) return r; }
    }

    /// For the website, without a wallet: a rule that is announced and has not begun yet, next to the present
    /// one. startsAt is 0 and `next` and `added` are empty if there is none.
    function announced() external view returns (uint256 startsAt, Rule memory present, Rule memory next, Set memory added) {
        present = ruleOf(currentEpoch());
        if (!_waiting()) return (0, present, next, added);
        uint256 k = rules.length - 1;
        next = rules[k];
        added = sets[k];
        startsAt = genesis + next.from * EPOCH;
    }

    /// The ops or the eco wallet names another wallet for itself; 0 takes that back. Nobody else can.
    function passOn(address next) external {
        bool isEco = msg.sender == eco;
        if (isEco) nextEco = next;
        else if (msg.sender == ops) nextOps = next;
        else revert NotYours();
        emit WalletNamed(isEco, next);
    }

    /// The named wallet takes over, at once. So an address that nobody has the key for, or a contract that
    /// cannot act, never gets there. What has not been paid yet goes to the new wallet, older weeks too.
    /// @param isEco which of the two it takes over
    function accept(bool isEco) external {
        if (msg.sender != (isEco ? nextEco : nextOps)) revert NotYours();
        if (msg.sender == ops || msg.sender == eco) revert BadInput(); // the two stay different
        if (isEco) (eco, nextEco) = (msg.sender, address(0));
        else (ops, nextOps) = (msg.sender, address(0));
        emit WalletChanged(isEco, msg.sender);
    }

    // ---------- 1. who holds which NFT ----------

    /// Records the present owner of each NFT, for all weeks until somebody records another one. The
    /// owner can do it, and anybody else for an owner who has a voter account with us (so nobody can
    /// use up NFTs of people who don't take part, before they sell them to somebody who does).
    /// An NFT that does not count for anybody in the running week counts for its owner at once. One
    /// that does stays where it is for this week and moves with the next one; that also happens when
    /// the new owner cannot be recorded, then it counts for nobody. So an NFT counts for one wallet
    /// per week, and a week that is over can never change.
    function register(uint256[] calldata tokenIds) external {
        for (uint256 i; i < tokenIds.length; ++i) _record(tokenIds[i]);
    }

    function _record(uint256 id) private {
        Nft storage x = _nft[id];
        uint256 g = x.gates;
        if (g == 0) {
            g = gatesOf(id);
            if (g == 0) revert NoGates(id);
            x.gates = uint16(g); // the table has two bytes per NFT
        }
        address owner = _ownerOf(id);
        address was = x.holder;
        if (owner == was) return;
        if (owner != msg.sender && source.accountOf(owner) == address(0)) {
            if (was == address(0)) return;
            owner = address(0);
        }
        uint256 at; // the week from which this counts; before week 0 begins, that week
        if (block.timestamp >= genesis) {
            uint256 cur = currentEpoch();
            at = holderAt(id, cur) == address(0) ? cur : cur + 1;
        }
        if (x.from != at) { x.prev = was; x.from = uint48(at); }
        x.holder = owner;
        if (was != address(0)) _addGates(was, at, uint208(g), false); // g has 16 bits
        if (owner != address(0)) _addGates(owner, at, uint208(g), true);
        emit Recorded(id, owner, at);
    }

    /// 0 for a burned NFT: then nobody owns it. The same whoever calls and with how much gas.
    function _ownerOf(uint256 id) private view returns (address owner) {
        require(gasleft() > ASK + ASK / 4, "gas"); // or too little gas would look like a burned NFT
        (bool ok, bytes memory d) = address(_setOf(id).nft).staticcall{gas: ASK}(abi.encodeCall(IERC721.ownerOf, (uint128(id))));
        if (ok && d.length >= 32) owner = address(uint160(abi.decode(d, (uint256))));
    }

    /// Adds or takes away gates of a wallet from week `at` on: the running or the next one. If there
    /// already is an entry for the next week, that one changes too.
    function _addGates(address wallet, uint256 at, uint208 g, bool plus) private {
        Gates[] storage h = _gates[wallet];
        uint256 i = h.length;
        while (i > 0 && h[i - 1].from > at) --i;
        if (i == 0 || h[i - 1].from != at) { // a new entry in place i
            h.push(Gates(uint48(at), 0));
            for (uint256 k = h.length - 1; k > i; --k) h[k] = h[k - 1];
            h[i] = Gates(uint48(at), i == 0 ? 0 : h[i - 1].gates);
            ++i;
        }
        for (uint256 k = i - 1; k < h.length; ++k) h[k].gates = plus ? h[k].gates + g : h[k].gates - g;
    }

    /// The collection a number belongs to; none if that set's rule has not begun yet.
    function _setOf(uint256 id) private view returns (Set memory s) {
        uint256 k = id >> 128;
        if (k == 0) return Set(nft, gateTable);
        if (k < rules.length && rules[k].from <= currentEpoch()) s = sets[k];
    }

    /// NAND gates of the NFT's netlist, 0 for ids that are not active.
    function gatesOf(uint256 id) public view returns (uint256 g) {
        address a = _setOf(id).gateTable;
        id = uint128(id);
        if (a == address(0) || 2 * id + 3 > a.code.length) return 0;
        assembly { // the table is code without functions, and only extcodecopy reads another contract's code
            mstore(0, 0)
            extcodecopy(a, 30, add(1, mul(2, id)), 2)
            g := mload(0)
        }
    }

    /// For whom an NFT counts in the running or the next week, 0 = nobody.
    function holderAt(uint256 id, uint256 e) public view returns (address) {
        Nft storage x = _nft[id];
        return e >= x.from ? x.holder : x.prev;
    }

    /// Gates that count for a wallet in week `e`. Final once that week is over.
    function gatesAt(address wallet, uint256 e) public view returns (uint256) {
        Gates[] storage h = _gates[wallet];
        for (uint256 i = h.length; i > 0; --i) if (h[i - 1].from <= e) return h[i - 1].gates;
        return 0;
    }

    /// How many FAB of a wallet's votes earn for the wallet itself in week `e`. The larger of the two
    /// counts, they are not added up. Final once that week is over, as gatesAt is; for a later week, what
    /// it would be as things stand now.
    function capOf(address wallet, uint256 e) public view returns (uint256) {
        Rule memory r = ruleOf(e);
        uint256 cap = gatesAt(wallet, e) * r.perGate;
        return cap > r.base ? cap : r.base;
    }

    // ---------- 2. a week's money comes in ----------

    /// Fetches what Fab X owes us, and gives every finished week exactly the amount that Fab X's own
    /// books show for it. FAB from anywhere else is added to the latest week that gets money.
    function settle() external nonReentrant {
        uint256 cur = currentEpoch();
        if (cur == 0) revert TooEarly();
        uint256 e = firstOpen;
        if (e + KEEP < cur) e = cur - KEEP;
        if (e == cur) return;
        source.pull(e, cur - 1); // what it cannot fetch now is fetched next time
        uint256 free = fab.balanceOf(address(this)) - reserved;
        uint256 week; uint256 amount; // found, but not booked yet
        bool all = true;              // no finished week before e is still waiting
        bool missing;                 // Fab X has paid for a week, but the money is not here yet
        for (; e < cur; ++e) {
            if (votesOf[e] == 0) { // not booked yet; a booked week always has votes, whatever the rule gives them
                (bool done, uint256 due) = source.dueOf(e); // reverts until our number on the board is known
                if (due > free) { missing = true; done = false; }
                else if (due > 0) {
                    if (amount > 0) _book(week, amount);
                    (week, amount) = (e, due);
                    free -= due;
                }
                if (!done) all = false;
            }
            if (all) firstOpen = e + 1;
        }
        if (amount > 0) _book(week, missing ? amount : amount + free);
    }

    function _book(uint256 e, uint256 incoming) private {
        (uint256 all, uint256 ours) = source.weekVotes(e); // the week is over, so these are final
        if (all < ours) all = ours; // cannot happen; if it ever did, nobody is paid too much
        Rule memory r = ruleOf(e); // the week's own, also if it is booked late
        uint256 toOps = (incoming * (ALL - r.voters)) / ALL;
        uint256 reward = incoming - toOps;
        uint256 outside = (reward * (all - ours)) / all;
        rewardOf[e] = reward; votesOf[e] = all; outsideOf[e] = all - ours;
        reserved += reward - outside;
        uint256 toEco = (incoming * r.eco) / ALL; // never more than toOps, which holds the project's whole part here
        toOps = toOps - toEco + outside;
        if (toEco > 0) fab.safeTransfer(eco, toEco);
        fab.safeTransfer(ops, toOps);
        emit Settled(e, incoming, toOps, toEco);
    }

    // ---------- 3. everybody is paid ----------

    /// votes: cast through our entrance in week `e`. counted: of these, up to the cap. toWallet and
    /// toOps: what they earn; 0 until the week is settled.
    function splitOf(uint256 e, address wallet) public view returns (uint256 votes, uint256 counted, uint256 toWallet, uint256 toOps) {
        votes = source.votesBy(wallet, e);
        uint256 cap = capOf(wallet, e);
        counted = votes < cap ? votes : cap;
        uint256 all = votesOf[e];
        if (all == 0) return (votes, counted, 0, 0);
        toWallet = (rewardOf[e] * counted) / all;
        toOps = (rewardOf[e] * (votes - counted)) / all;
    }

    /// Sends each wallet its share of a settled week, and ops what the wallet's votes above the cap
    /// earned. Wallets that were paid already, or have nothing to get, are passed over.
    function payMany(uint256 e, address[] calldata wallets) external nonReentrant {
        uint256 opsSum;
        for (uint256 i; i < wallets.length; ++i) {
            address w = wallets[i];
            if (isPaid[e][w]) continue;
            (uint256 votes, uint256 counted, uint256 toWallet, uint256 toOps) = splitOf(e, w);
            if (toWallet + toOps == 0) continue;
            isPaid[e][w] = true;
            paidOf[e][w] = toWallet;
            reserved -= toWallet + toOps;
            opsSum += toOps;
            if (toWallet > 0) fab.safeTransfer(w, toWallet);
            emit Paid(e, w, votes, counted, toWallet, toOps);
        }
        if (opsSum > 0) fab.safeTransfer(ops, opsSum);
    }
}
