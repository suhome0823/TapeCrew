// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {Memory} from "oz56/utils/Memory.sol";
import {RLP} from "oz56/utils/RLP.sol";
import {TrieProof} from "oz56/utils/cryptography/TrieProof.sol";

interface IFabSplitter {
    struct Rule { uint48 from; uint16 voters; uint16 eco; uint64 perGate; uint64 base; }
    function fab() external view returns (IERC20);
    function source() external view returns (IFabAdapter);
    function ops() external view returns (address);
    function eco() external view returns (address);
    function currentEpoch() external view returns (uint256);
    function firstOpen() external view returns (uint256);
    function rewardOf(uint256 e) external view returns (uint256);
    function votesOf(uint256 e) external view returns (uint256);
    function outsideOf(uint256 e) external view returns (uint256);
    function ruleOf(uint256 e) external view returns (Rule memory);
    function capOf(address wallet, uint256 e) external view returns (uint256);
    function settle() external;
    function passOn(address next) external;
    function accept(bool isEco) external;
}
interface IFabAdapter {
    function fabx() external view returns (address);
    function appId() external view returns (uint256);
    function bound() external view returns (bool);
    function firstWeek() external view returns (uint256);
    function accountOf(address wallet) external view returns (address);
    function votesBy(address wallet, uint256 e) external view returns (uint256);
}

/// 在 Fab X 官网直接投给我们的票，赚的钱里 voterShare（85%）分给投票的钱包，其余转给项目钱包。
///
/// 现有的 FabSplitterV2 一行不改。它结算时把直投票那份转给「运营钱包」；运营钱包把这个位置交给本合约，钱就先到这里。
/// 本合约按链上能证明的投票记录分。不归投票人的（固定的 5%、入口票超额度那份、直投票里剩下的）原样转给项目钱包。
///
/// 谁投了多少，不靠任何人报名单：任何人交上一笔投票的收据证明，本合约拿区块哈希核对，再从 Fab X 的 Voted 事件里读。
/// 每个人分多少只看「他的票 ÷ 全部直投票」，全部直投票是 FabSplitterV2 记的数。漏了别人的记录，不影响他，也不会多发。
///
/// 周：和 FabSplitterV2 一样从 0 数，周一 00:00 UTC（首尔 09:00）换周。只分部署那一周以后的，所以第一周的第一张票起都能证明。
contract DirectVoteSplitter is ReentrancyGuard {
    using SafeERC20 for IERC20;
    using Memory for *;
    using RLP for *;

    bytes32 public constant VOTED = keccak256("Voted(uint256,uint256,address,uint256)");
    address public constant HISTORY = 0x0000F90827F1C53a10cb7A02335B175320002935; // EIP-2935，最近 8191 个区块的哈希
    uint256 public constant ALL = 10_000;
    uint256 public constant EXPIRY = 8;      // 一周记账后再过 8 周，没人证明、没领走的归项目钱包
    uint256 public constant EXIT_NOTICE = 3; // 撤回要提前公布，从公布时算起第 3 个新的一周才生效，至少 14 天

    IFabSplitter public immutable splitter;
    IFabAdapter public immutable adapter;
    IERC20 public immutable fab;
    address public immutable fabx;
    uint256 public immutable appId;
    uint256 public immutable firstWeek;   // 第 0 周在 Fab X 那边的周号
    uint256 public immutable deployEpoch; // 部署在哪一周。这一周和以前的都不归这里分
    uint256 public immutable voterShare;  // 直投收入里给投票人的份额，8500 = 85%
    bool public immutable capped;         // true：官网票和拼好矿入口票共用一个 NFT 额度

    address public opsWallet;             // 项目钱包，除了投票人那份以外的都转给它
    address public nextOpsWallet;
    uint256 public firstEpoch = type(uint256).max; // 从哪一周开始归这里分
    uint256 public endEpoch = type(uint256).max;   // 从哪一周开始不归这里分
    uint256 public open;                  // 这一周以前的都已经记账，或确定没有收入
    uint256 public reserved;              // 所有 leftOf 加起来

    mapping(uint256 number => bytes32) public hashOf;                    // 存下来的区块哈希
    mapping(bytes32 => uint256) private _seen;                           // 用过的投票记录，一个数记同一笔交易里的 256 条
    mapping(uint256 e => mapping(address wallet => uint256)) public votes; // 已证明的直投票
    mapping(uint256 e => uint256) public provenOf;                       // 已证明的直投票合计
    mapping(uint256 e => uint256) public bookedIn;                       // 在哪一周记的账，0 是还没记
    mapping(uint256 e => bool) public closed;
    mapping(uint256 e => uint256) public poolOf;                         // 直投人一共能分多少
    mapping(uint256 e => uint256) public leftOf;                         // 其中还没发出去的
    mapping(uint256 e => mapping(address wallet => uint256)) public paidOf;
    mapping(uint256 e => mapping(address wallet => uint256)) public overOf; // 超额度、转给项目钱包的

    event Started(uint256 firstEpoch);
    event Kept(uint256 indexed number, bytes32 hash);
    event Recorded(uint256 indexed epoch, address indexed wallet, uint256 votes, uint256 number, uint256 txIndex, uint256 logIndex);
    event Booked(uint256 indexed epoch, uint256 pool, uint256 outsideVotes);
    event Paid(uint256 indexed epoch, address indexed wallet, address to, uint256 amount);
    event Closed(uint256 indexed epoch, uint256 left);
    event ExitAnnounced(uint256 endEpoch);
    event WalletNamed(address next);
    event WalletChanged(address wallet);

    error Bad(string what);

    /// @param opsWallet_ 项目钱包。现在的运营钱包是普通钱包时，只能填它，免得填错；它已经是一份合约时（比如以后换第二份），填真正的钱包
    constructor(IFabSplitter splitter_, address opsWallet_, uint256 voterShare_, bool capped_) {
        splitter = splitter_; adapter = splitter_.source(); fab = splitter_.fab();
        fabx = adapter.fabx(); appId = adapter.appId(); firstWeek = adapter.firstWeek();
        if (!adapter.bound() || voterShare_ == 0 || voterShare_ > ALL) revert Bad("input");
        address now_ = splitter_.ops();
        if (opsWallet_ == address(0) || (opsWallet_ != now_ && now_.code.length == 0)) revert Bad("wallet");
        opsWallet = opsWallet_; deployEpoch = splitter_.currentEpoch(); voterShare = voterShare_; capped = capped_;
    }

    // ---------- 接手和交还 ----------

    /// 运营钱包先在 FabSplitterV2 上 passOn(本合约)，到了下一周，谁都能点这个。
    /// 以前的周必须都结算完：那些周的直投票那份还是直接进项目钱包，和这里的钱不会混。
    function start() external nonReentrant {
        if (firstEpoch != type(uint256).max) revert Bad("started");
        uint256 cur = splitter.currentEpoch();
        if (cur <= deployEpoch) revert Bad("next week");
        if (splitter.ops() != opsWallet) revert Bad("wallet"); // 部署以后运营钱包换过人：先用 nameWallet、acceptWallet 跟着换
        if (splitter.firstOpen() != cur) revert Bad("settle first");
        firstEpoch = cur; open = cur;
        splitter.accept(false);
        emit Started(cur);
    }

    /// 项目钱包公布撤回。已经开始的周和接下来两周照旧分。公布了不能收回；想继续用，到期收回位置后再交给一份新的。
    function announceExit() external {
        if (msg.sender != opsWallet || endEpoch != type(uint256).max || firstEpoch == type(uint256).max) revert Bad("exit");
        endEpoch = splitter.currentEpoch() + EXIT_NOTICE;
        emit ExitAnnounced(endEpoch);
    }

    /// 到期后谁都能点：把位置交还给项目钱包，它再在 FabSplitterV2 上 accept(false)。没发完的周留在这里继续发。
    /// 到期前的周都结算完才行，否则那一周的钱会到别处，这里发不出去。这期间到的钱照样转给项目钱包。
    function exit() external nonReentrant {
        if (splitter.currentEpoch() < endEpoch || splitter.firstOpen() < endEpoch) revert Bad("too early");
        _sweep();
        splitter.passOn(opsWallet);
    }

    /// 项目钱包换地址：旧的提名，新的接手。
    function nameWallet(address next) external {
        if (msg.sender != opsWallet) revert Bad("wallet");
        nextOpsWallet = next;
        emit WalletNamed(next);
    }
    function acceptWallet() external {
        if (msg.sender != nextOpsWallet) revert Bad("wallet");
        opsWallet = msg.sender; nextOpsWallet = address(0);
        emit WalletChanged(msg.sender);
    }

    // ---------- 谁投了多少 ----------

    /// 最近 256 个区块用 BLOCKHASH，再往前到 8191 个问 EIP-2935 的系统合约。问不到就是 0。
    /// 自己写而不用 OpenZeppelin 的 Blockhash：那一版不看调用成没成功，系统合约带着文字报错时会把报错当成哈希。
    function blockHash(uint256 number) public view returns (bytes32 h) {
        if (number >= block.number) return 0;
        if (block.number - number <= 256) return blockhash(number);
        (bool ok, bytes memory d) = HISTORY.staticcall(abi.encode(number));
        if (ok && d.length == 32) h = bytes32(d);
    }

    /// 存下一个区块的哈希，以后再交证明也行。链上只留最近 8191 个区块（约 2 小时 16 分）。谁都能点。
    /// 错过了：从一个还认得的区块开始，带上它和更早的区块头，一个接一个往回走，存下最后走到的那个。
    /// @param number 从哪个区块开始，链上还认得它，或者以前存过
    /// @param headers 这个区块的区块头、前一个的、再前一个的……空着就只存 number 自己
    function keep(uint256 number, bytes[] calldata headers) external {
        bytes32 h = hashOf[number];
        if (h == 0) h = blockHash(number);
        if (h == 0) revert Bad("unknown block");
        for (uint256 i; i < headers.length; ++i) {
            bytes calldata x = headers[i];
            // 哈希对得上，就是真的区块头。它总是比 255 字节长：0xf9、两个字节的长度、0xa0、32 个字节的父哈希
            if (keccak256(x) != h || x[0] != 0xf9 || x[3] != 0xa0) revert Bad("header");
            h = bytes32(x[4:36]); --number;
        }
        hashOf[number] = h;
        emit Kept(number, h);
    }

    /// 这条投票记录用过没有：哪个区块、第几笔交易、这笔交易里第几条事件。
    function seen(uint256 number, uint256 txIndex, uint256 logIndex) public view returns (bool) { return _seen[keccak256(abi.encode(number, txIndex, logIndex >> 8))] >> (logIndex & 255) & 1 == 1; }

    /// 交一笔交易里的官网直投，谁都能替任何人交。
    /// @param header 投票那个区块的区块头（RLP）
    /// @param txIndex 交易在区块里的序号
    /// @param proof 从收据树根到这份收据的节点
    /// @param logIndexes 哪几条是投给我们的 Voted 事件，在这份收据里从 0 数。用过的跳过；一条新的都没有就退回
    function record(bytes calldata header, uint256 txIndex, bytes[] calldata proof, uint256[] calldata logIndexes) external {
        Memory.Slice[] memory f = RLP.decodeList(header);
        uint256 number = f[8].readUint256(); bytes32 h = keccak256(header);
        if (hashOf[number] != h && blockHash(number) != h) revert Bad("unknown block");

        bytes memory r = TrieProof.traverse(f[5].readBytes32(), RLP.encode(txIndex), proof);
        Memory.Slice s = r.asSlice();
        if (uint8(r[0]) < 0x80) s = s.slice(1); // 新类型的交易，收据前面多一个字节的类型号
        Memory.Slice[] memory logs = s.readList()[3].readList();
        address checked; bool fresh;
        for (uint256 i; i < logIndexes.length; ++i) {
            uint256 li = logIndexes[i];
            if (seen(number, txIndex, li)) continue;
            _seen[keccak256(abi.encode(number, txIndex, li >> 8))] |= 1 << (li & 255); fresh = true;
            (uint256 e, address wallet, uint256 amount) = _read(logs[li]);
            if (wallet != checked) { if (isCrewAccount(wallet)) revert Bad("crew"); checked = wallet; } // 从拼好矿入口投的，现有合约已经分过了
            votes[e][wallet] += amount; provenOf[e] += amount;
            if (bookedIn[e] > 0 && provenOf[e] > splitter.outsideOf(e)) revert Bad("too many"); // 不会发生；真发生了也不会多发
            emit Recorded(e, wallet, amount, number, txIndex, li);
        }
        if (!fresh) revert Bad("seen");
    }

    /// 只认 Fab X 投票合约自己发的、投给我们的，而且是归这里分的周。
    function _read(Memory.Slice x) private view returns (uint256 e, address wallet, uint256 amount) {
        Memory.Slice[] memory log = x.readList(); Memory.Slice[] memory t = log[1].readList();
        if (log[0].readAddress() != fabx || t.length != 4 || t[0].readBytes32() != VOTED || uint256(t[2].readBytes32()) != appId) revert Bad("not our vote");
        uint256 week = uint256(t[1].readBytes32());
        if (week <= firstWeek + deployEpoch) revert Bad("week"); // 部署那一周和以前的
        e = week - firstWeek;
        if (closed[e] || e >= endEpoch || (firstEpoch != type(uint256).max && e < firstEpoch)) revert Bad("week");
        wallet = address(uint160(uint256(t[3].readBytes32()))); amount = uint256(bytes32(log[2].readBytes()));
    }

    /// 名单合约开出来的小账户。只信名单合约的记录，对方自称 owner 没用。
    /// 问 owner() 只给 1 万 gas、只取 32 个字节：对方是别人写的合约，不让它拖垮这笔交易。gas 不够问的就退回，不当作「不是」。
    function isCrewAccount(address a) public view returns (bool) {
        if (a.code.length == 0) return false;
        if (gasleft() < 15_000) revert Bad("gas");
        bytes4 sig = bytes4(keccak256("owner()")); bool ok; uint256 o;
        assembly ("memory-safe") {
            mstore(0, sig)
            ok := staticcall(10000, a, 0, 4, 0, 32)
            ok := and(ok, eq(returndatasize(), 32))
            o := mload(0)
        }
        return ok && o >> 160 == 0 && adapter.accountOf(address(uint160(o))) == a;
    }

    // ---------- 钱 ----------

    /// 结算一条龙：让现有合约结算，记账，把不归投票人的转给项目钱包。谁都能点。
    function settle() external nonReentrant { splitter.settle(); _sweep(); }
    /// 只做后两步。
    function sweep() external nonReentrant { _sweep(); }

    /// 看现有合约记好了哪几周，把投票人那份留出来。它们可能不按顺序到，所以每次都从最早没完的那周看起。
    function _book() private {
        if (firstEpoch == type(uint256).max) return;
        uint256 now_ = splitter.currentEpoch(); uint256 cur = now_ > endEpoch ? endEpoch : now_;
        uint256 done = splitter.firstOpen(); bool all = true;
        for (uint256 e = open; e < cur; ++e) {
            if (bookedIn[e] == 0) {
                uint256 total = splitter.votesOf(e);
                if (total > 0) {
                    bookedIn[e] = now_;
                    uint256 outside = splitter.outsideOf(e); uint256 share = splitter.ruleOf(e).voters;
                    // 现有合约转来的直投那份，算法和它的 _book() 一样；那是收入的 voters/10000（现在是 90%），从里面取 85%
                    uint256 came = (splitter.rewardOf(e) * outside) / total;
                    uint256 pool = Math.mulDiv(came, Math.min(voterShare, share), share);
                    poolOf[e] = pool; leftOf[e] = pool; reserved += pool;
                    emit Booked(e, pool, outside);
                } else if (e >= done) all = false; // 还没结算
            }
            if (all) open = e + 1;
        }
    }

    function _sweep() private {
        _book();
        uint256 free = fab.balanceOf(address(this)) - reserved;
        if (free > 0) fab.safeTransfer(opsWallet, free);
    }

    /// 他这一周还能拿多少；over 是其中超额度、归项目钱包的。没结算是 0。
    function owed(uint256 e, address wallet) public view returns (uint256 toWallet, uint256 over) {
        uint256 v = votes[e][wallet]; uint256 pool = poolOf[e];
        if (v == 0 || pool == 0 || closed[e]) return (0, 0);
        uint256 counted = v;
        if (capped) { uint256 cap = splitter.capOf(wallet, e); uint256 used = adapter.votesBy(wallet, e); counted = Math.min(v, cap > used ? cap - used : 0); }
        uint256 outside = splitter.outsideOf(e);
        toWallet = Math.mulDiv(pool, counted, outside) - paidOf[e][wallet];
        over = Math.mulDiv(pool, v - counted, outside) - overOf[e][wallet];
    }

    /// 自动发：直接打到投票的钱包，谁都能点，不用本人签名。合约地址跳过，免得打进去取不出来，它自己来 claim。
    function payMany(uint256 e, address[] calldata wallets) external nonReentrant {
        _book();
        for (uint256 i; i < wallets.length; ++i) if (!isContract(wallets[i])) _pay(e, wallets[i], wallets[i]);
        _sweep();
    }

    /// 自己领，可以指定收款地址。给合约钱包用。
    function claim(uint256 e, address to) external nonReentrant {
        if (to == address(0) || to == address(this)) revert Bad("to");
        _book();
        _pay(e, msg.sender, to);
        _sweep();
    }

    function _pay(uint256 e, address wallet, address to) private {
        (uint256 a, uint256 over) = owed(e, wallet);
        if (a + over == 0) return;
        paidOf[e][wallet] += a; overOf[e][wallet] += over; leftOf[e] -= a + over; reserved -= a + over;
        if (a > 0) { fab.safeTransfer(to, a); emit Paid(e, wallet, to, a); }
    }

    /// 普通钱包开了 EIP-7702 委托，代码是 0xef0100 开头的 23 个字节，仍然当钱包。
    function isContract(address a) public view returns (bool) { bytes memory c = a.code; return c.length > 0 && !(c.length == 23 && bytes3(c) == 0xef0100); }

    /// 过了 8 周：没人证明的、没领走的、零头，转给项目钱包，这一周关掉。钱晚到的，从记账那一周算起。
    function close(uint256 e) external nonReentrant {
        _book();
        if (bookedIn[e] == 0 || closed[e] || splitter.currentEpoch() < bookedIn[e] + EXPIRY) revert Bad("too early");
        closed[e] = true; uint256 left = leftOf[e]; leftOf[e] = 0; reserved -= left;
        emit Closed(e, left);
        _sweep();
    }
}
