// 底层：读链和发交易，不涉及具体规则。合约的函数都在 contract.js 里用。
// 没有后端，没有私钥：读走公共节点，写只交给用户自己的钱包签名。
window.Chain = (() => {
  const C = window.SITE;
  const SEL = {
    'genesis()': '0xa7f0b3de',
    'announced()': '0xba38c599',
    'NOTICE()': '0x4bfee686',
    'leaving()': '0xaf56f7dc',
    'leave()': '0xd66d9e19',
    'name()': '0x06fdde03',
    'gatesAt(address,uint256)': '0x630aa7ec',
    'ops()': '0xe70abe92',
    'eco()': '0x94e63e63',
    'holder()': '0xe534155d',
    'account()': '0x5dab2420',
    'weekOf(uint256)': '0xb5c29887',
    'weeksData(uint256)': '0xc45b9733',
    'currentRate()': '0xf9f8bdb7',
    'votes(uint256,uint256)': '0xc6e36a32',
    'active()': '0x02fb0c5e',
    'payee()': '0xae90b213',
    'source()': '0x67e828bf',
    'oldAccount()': '0xf94825bf',
    'weeklyRecipient(uint256,uint256)': '0x51b17a72',
    'off(uint256)': '0x9152a319', // Fab X 的投票合约没公开源码，函数原名不知道；在主网副本上试过：1 是被暂停
    'bound()': '0xbe4df7d6',
    'appId()': '0x80afdea8',
    'exitAt()': '0xd858dbfe',
    'since()': '0x3dc54b40',
    'works(address)': '0x607dd6e4',
    'balanceOf(address)': '0x70a08231',
    'walletCount()': '0x29b57c69',
    'accountOf(address)': '0x8086b8ba',
    'firstOpen()': '0x2f6b20fc',
    'rewardOf(uint256)': '0xdaa3770c',
    'stake(address)': '0x26476204',
    'usedIn(uint256)': '0x88bd78cc',
    'withdrawable(address)': '0xce513b6f',
    'autoVote()': '0x8208fe84',
    'open(bool,uint256[])': '0x31df4feb',
    'approve(address,uint256)': '0x095ea7b3',
    'depositAndVote(uint256)': '0x0c30a569',
    'cast()': '0x96d373e5',
    'setAutoVote(bool)': '0x8d385543',
    'register(uint256[])': '0x7a34289d',
    'settle()': '0x11da60b4',
    'payMany(uint256,address[])': '0xf1692a96',
    'withdraw(uint256)': '0x2e1a7d4d',
  };
  // 合约报的错对应 lang.js 里的哪句话
  const ERR = { '0x2bb9acf7': 'eBad', '0x4a636d30': 'eYours', '0x085de625': 'e085', '0x18c550ca': 'eId', '0xc0fc8a8a': 'eMgr', '0xd64ba91d': 'eHold', '0x6fed7d85': 'eEarly', '0x3e9e04ab': 'eLate', '0x51ec9c8b': 'eLeft', '0x3b0b5b7d': 'eFee' };

  const word = v => (typeof v === 'string' && v.startsWith('0x') ? BigInt(v) : BigInt(v)).toString(16).padStart(64, '0');
  // 参数只有四种：数字、地址、数字数组、文字（写成 { text }）
  function encode(sig, args = []) {
    let head = '', tail = '';
    for (const a of args) {
      if (Array.isArray(a)) {
        head += word(args.length * 32 + tail.length / 2);
        tail += word(a.length) + a.map(word).join('');
      } else if (a && a.text != null) {
        const b = [...new TextEncoder().encode(a.text)].map(x => x.toString(16).padStart(2, '0')).join('');
        head += word(args.length * 32 + tail.length / 2);
        tail += word(b.length / 2) + b.padEnd(Math.ceil(b.length / 64) * 64, '0');
      } else head += word(a);
    }
    return (SEL[sig] || '') + head + tail;
  }

  let id = 0;
  const WAIT = 15000; // 一个节点 15 秒没回应就换下一个
  // 合约自己拒绝的，换哪个节点都一样；限流、出错、答非所问的，换下一个节点
  const reverted = e => !!e?.rpc && (e.rpc.code === 3 || /revert/i.test(e.rpc.message || ''));
  async function rpc(method, params) {
    let last;
    for (const url of C.rpc) {
      try {
        const stop = AbortSignal.timeout ? AbortSignal.timeout(WAIT) : undefined;
        const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }), signal: stop });
        const j = await r.json();
        if (j.error) { const e = new Error(j.error.message); e.rpc = j.error; throw e; }
        if (!('result' in j)) throw new Error('empty');
        return j.result;
      } catch (e) { if (reverted(e)) throw e; if (!last?.rpc) last = e; }
    }
    throw last;
  }
  const words = hex => { const o = []; for (let i = 2; i < hex.length; i += 64) o.push(BigInt('0x' + hex.slice(i, i + 64))); return o; };
  async function read(to, sig, ...args) {
    const r = await rpc('eth_call', [{ to, data: encode(sig, args) }, 'latest']);
    if (!r || r === '0x') throw new Error('empty');
    return words(r);
  }
  // 一次读很多：把一小段只读代码交给 eth_call 跑一遍，不部署、不花钱。源码在 tools/lens/
  const LENS = {
    Owned: '0x608060405234801561001057600080fd5b5060405161023f38038061023f83398101604081905261002f91610165565b600061003b83836101be565b6001600160401b03811115610052576100526101d7565b60405190808252806020026020018201604052801561007b578160200160208202803683370190505b5090506000835b8381101561013e576040516331a9108f60e11b8152600481018290526001600160a01b03881690636352211e90602401602060405180830381865afa9250505080156100eb575060408051601f3d908101601f191682019092526100e8918101906101ed565b60015b1561013657866001600160a01b0316816001600160a01b031603610134578184846101158161020f565b95508151811061012757610127610228565b6020026020010181815250505b505b600101610082565b506020810260208301f35b80516001600160a01b038116811461016057600080fd5b919050565b6000806000806080858703121561017b57600080fd5b61018485610149565b935061019260208601610149565b6040860151606090960151949790965092505050565b634e487b7160e01b600052601160045260246000fd5b818103818111156101d1576101d16101a8565b92915050565b634e487b7160e01b600052604160045260246000fd5b6000602082840312156101ff57600080fd5b61020882610149565b9392505050565b600060018201610221576102216101a8565b5060010190565b634e487b7160e01b600052603260045260246000fdfe',
    Holders: '0x608060405234801561001057600080fd5b506040516103d43803806103d483398101604081905261002f9161026c565b60008151600261003f919061036b565b6001600160401b0381111561005657610056610256565b60405190808252806020026020018201604052801561007f578160200160208202803683370190505b50905060005b825181101561022e57846001600160a01b03166329f0897f8483815181106100af576100af610388565b6020026020010151866040518363ffffffff1660e01b81526004016100de929190918252602082015260400190565b602060405180830381865afa1580156100fb573d6000803e3d6000fd5b505050506040513d601f19601f8201168201806040525081019061011f919061039e565b6001600160a01b03168261013483600261036b565b8151811061014457610144610388565b602002602001018181525050846001600160a01b03166329f0897f84838151811061017157610171610388565b602002602001015186600161018691906103c0565b6040516001600160e01b031960e085901b16815260048101929092526024820152604401602060405180830381865afa1580156101c7573d6000803e3d6000fd5b505050506040513d601f19601f820116820180604052508101906101eb919061039e565b6001600160a01b03168261020083600261036b565b61020b9060016103c0565b8151811061021b5761021b610388565b6020908102919091010152600101610085565b50602081510260208201f35b80516001600160a01b038116811461025157600080fd5b919050565b634e487b7160e01b600052604160045260246000fd5b60008060006060848603121561028157600080fd5b61028a8461023a565b6020850151604086015191945092506001600160401b038111156102ad57600080fd5b8401601f810186136102be57600080fd5b80516001600160401b038111156102d7576102d7610256565b604051600582901b90603f8201601f191681016001600160401b038111828210171561030557610305610256565b60405291825260208184018101929081018984111561032357600080fd5b6020850194505b838510156103465784518082526020958601959093500161032a565b50809450505050509250925092565b634e487b7160e01b600052601160045260246000fd5b808202811582820484141761038257610382610355565b92915050565b634e487b7160e01b600052603260045260246000fd5b6000602082840312156103b057600080fd5b6103b98261023a565b9392505050565b808201808211156103825761038261035556fe',
    Board: '0x608060405234801561001057600080fd5b5060405161038538038061038583398101604081905261002f91610267565b600061003b83836102c0565b6100469060026102d9565b6001600160401b0381111561005d5761005d6102f0565b604051908082528060200260200182016040528015610086578160200160208202803683370190505b5090506000835b8381101561024057604051633d6b8fb960e11b8152600481018290526000906001600160a01b03891690637ad71f7290602401602060405180830381865afa1580156100dd573d6000803e3d6000fd5b505050506040513d601f19601f820116820180604052508101906101019190610306565b90506001600160a01b038116848461011881610328565b95508151811061012a5761012a610341565b602002602001018181525050866001600160a01b03166326476204896001600160a01b0316638086b8ba846040518263ffffffff1660e01b81526004016101719190610357565b602060405180830381865afa15801561018e573d6000803e3d6000fd5b505050506040513d601f19601f820116820180604052508101906101b29190610306565b6040518263ffffffff1660e01b81526004016101ce9190610357565b602060405180830381865afa1580156101eb573d6000803e3d6000fd5b505050506040513d601f19601f8201168201806040525081019061020f919061036b565b848461021a81610328565b95508151811061022c5761022c610341565b60209081029190910101525060010161008d565b506020810260208301f35b80516001600160a01b038116811461026257600080fd5b919050565b6000806000806080858703121561027d57600080fd5b6102868561024b565b93506102946020860161024b565b6040860151606090960151949790965092505050565b634e487b7160e01b600052601160045260246000fd5b818103818111156102d3576102d36102aa565b92915050565b80820281158282048414176102d3576102d36102aa565b634e487b7160e01b600052604160045260246000fd5b60006020828403121561031857600080fd5b6103218261024b565b9392505050565b60006001820161033a5761033a6102aa565b5060010190565b634e487b7160e01b600052603260045260246000fd5b6001600160a01b0391909116815260200190565b60006020828403121561037d57600080fd5b505191905056fe',
    Faces: '0x608060405234801561001057600080fd5b5060405161049338038061049383398101604081905261002f916102ee565b60008351600261003f91906103fe565b6001600160401b03811115610056576100566102d8565b60405190808252806020026020018201604052801561007f578160200160208202803683370190505b50905060005b84518110156100da5761009981600161041b565b6000808784815181106100ae576100ae61042e565b6020908102919091018101516001600160a01b0316825281019190915260400160002055600101610085565b50825b828110156102b0576040516329f0897f60e01b815260048101829052602481018790526000906001600160a01b038916906329f0897f90604401602060405180830381865afa158015610134573d6000803e3d6000fd5b505050506040513d601f19601f820116820180604052508101906101589190610444565b90506001600160a01b03811661016e57506102a8565b6001600160a01b038116600090815260208190526040812054908190036101965750506102a8565b604051632f8f252560e11b8152600481018490526000906001600160a01b038b1690635f1e4a4a90602401602060405180830381865afa1580156101de573d6000803e3d6000fd5b505050506040513d601f19601f820116820180604052508101906102029190610466565b90508460016102128460026103fe565b61021c919061047f565b8151811061022c5761022c61042e565b60200260200101518111156102a4578385600261024985826103fe565b610253919061047f565b815181106102635761026361042e565b60209081029190910101528085600161027d8560026103fe565b610287919061047f565b815181106102975761029761042e565b6020026020010181815250505b5050505b6001016100dd565b50602081510260208201f35b80516001600160a01b03811681146102d357600080fd5b919050565b634e487b7160e01b600052604160045260246000fd5b600080600080600060a0868803121561030657600080fd5b61030f866102bc565b6020870151604088015191965094506001600160401b0381111561033257600080fd5b8601601f8101881361034357600080fd5b80516001600160401b0381111561035c5761035c6102d8565b604051600582901b90603f8201601f191681016001600160401b038111828210171561038a5761038a6102d8565b60405291825260208184018101929081018b8411156103a857600080fd5b6020850194505b838510156103cb578451808252602095860195909350016103af565b5060608a01516080909a0151989b979a5098979695505050505050565b634e487b7160e01b600052601160045260246000fd5b8082028115828204841417610415576104156103e8565b92915050565b80820180821115610415576104156103e8565b634e487b7160e01b600052603260045260246000fd5b60006020828403121561045657600080fd5b61045f826102bc565b9392505050565b60006020828403121561047857600080fd5b5051919050565b81810381811115610415576104156103e856fe',
    Weeks: '0x608060405234801561001057600080fd5b506040516104fc3803806104fc83398101604081905261002f916103a4565b600061003b83836103fd565b610046906007610416565b6001600160401b0381111561005d5761005d61042d565b604051908082528060200260200182016040528015610086578160200160208202803683370190505b5090506000835b8381101561037d57604051633765119f60e01b81526001600160a01b03881690633765119f906100c39084908a90600401610443565b608060405180830381865afa1580156100e0573d6000803e3d6000fd5b505050506040513d601f19601f82011682018060405250810190610104919061045a565b86868151811061011657610116610490565b602002602001018787600161012b91906104a6565b8151811061013b5761013b610490565b602002602001018888600261015091906104a6565b8151811061016057610160610490565b602002602001018989600361017591906104a6565b8151811061018557610185610490565b6020908102919091010193909352929091529190525260405163d0ce095760e01b81526001600160a01b0388169063d0ce0957906101c99084908a90600401610443565b602060405180830381865afa1580156101e6573d6000803e3d6000fd5b505050506040513d601f19601f8201168201806040525081019061020a91906104b9565b610215576000610218565b60015b60ff16836102278460046104a6565b8151811061023757610237610490565b6020908102919091010152604051632af1051760e11b81526001600160a01b038816906355e20a2e906102709084908a90600401610443565b602060405180830381865afa15801561028d573d6000803e3d6000fd5b505050506040513d601f19601f820116820180604052508101906102b191906104e2565b836102bd8460056104a6565b815181106102cd576102cd610490565b60209081029190910101526040516336a8ddc360e21b8152600481018290526001600160a01b0388169063daa3770c90602401602060405180830381865afa15801561031d573d6000803e3d6000fd5b505050506040513d601f19601f8201168201806040525081019061034191906104e2565b8361034d8460066104a6565b8151811061035d5761035d610490565b60209081029190910101526103736007836104a6565b915060010161008d565b506020810260208301f35b80516001600160a01b038116811461039f57600080fd5b919050565b600080600080608085870312156103ba57600080fd5b6103c385610388565b93506103d160208601610388565b6040860151606090960151949790965092505050565b634e487b7160e01b600052601160045260246000fd5b81810381811115610410576104106103e7565b92915050565b8082028115828204841417610410576104106103e7565b634e487b7160e01b600052604160045260246000fd5b9182526001600160a01b0316602082015260400190565b6000806000806080858703121561047057600080fd5b505082516020840151604085015160609095015191969095509092509050565b634e487b7160e01b600052603260045260246000fd5b80820180821115610410576104106103e7565b6000602082840312156104cb57600080fd5b815180151581146104db57600080fd5b9392505050565b6000602082840312156104f457600080fd5b505191905056fe',
  };
  async function lens(name, ...args) {
    const r = await rpc('eth_call', [{ data: LENS[name] + encode('', args) }, 'latest']);
    return !r || r === '0x' ? [] : words(r);
  }
  const one = async (...a) => (await read(...a))[0];
  const addr = v => '0x' + v.toString(16).padStart(40, '0');
  const now = async () => Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));

  // 手续费上限太低：合约报 "gas"，或者干脆用光了
  const say = (k, ...a) => window.T(k, ...a);
  const lowGas = s => /out of gas|0{63}3676173|reason string 'gas'|revert(ed)?:? *\\?"?gas\b/i.test(s);
  function explain(e) {
    if (e?.say) return e.say;
    if (e?.low) return say('low1');
    if (e?.mismatch) return say('mismatch');
    const s = JSON.stringify([e?.rpc, e?.data, e?.message, e?.error]) || '';
    if (lowGas(s)) return say('low1');
    for (const k in ERR) if (s.includes(k)) return say(ERR[k], (v => ERR[k] === 'eFee' ? Number(v) / 1e18 : v)(BigInt('0x' + (s.split(k)[1].match(/^[0-9a-f]{64}/) || ['0'])[0])));
    if (/not open|unbound/.test(s)) return say('eOpen');
    if (/no votes left/.test(s)) return say('eNoVotes');
    if (/["' ]locked["'\\]/.test(s)) return say('eLocked');
    if (/["' ]stopped["'\\]/.test(s)) return say('eStopped');
    if (/"exists"|exists/.test(s)) return say('eExists');
    if (/["' ]early["'\\]/.test(s)) return say('eTue');
    if (/["' ]owner["'\\]/.test(s)) return say('eOwner');
    if (e?.code === 4001 || /reject|denied/i.test(e?.message || '')) return say('eNo');
    if (/timed out|abort|Failed to fetch|NetworkError/i.test(s + e)) return say('eNode');
    if (/insufficient funds/i.test(s)) return say('eOkb');
    if (/"empty"/.test(s) || (e?.rpc && !reverted(e))) return say('eBusy');
    if (e?.code === -32002) return say('eWindow');
    // 节点和钱包给的原文不往页面上放：看不懂，也可能写着别的
    console.warn(e); return say('eUnknown');
  }

  // 连的是哪个钱包，后面就一直用哪个
  let prov = null; const wallet = () => prov || window.ethereum || window.okxwallet;
  let me = '';
  // 钱包报账户变了：有的钱包刚连上也报一次，报的就是连上的这个，不用理。真换了，或者断开了，才算没连过
  const heard = new WeakSet(); let onSwitch = () => {}, said = '';
  const drop = () => { me = ''; };
  function listen(w) {
    if (heard.has(w) || !w.on) return; heard.add(w);
    w.on('accountsChanged', l => { const a = said = String(l?.[0] || '').toLowerCase(); if (!me || a === me) return; drop(); onSwitch(); });
  }
  async function connect() {
    const w = window.ethereum || window.okxwallet;
    if (!w) throw Object.assign(new Error('no wallet'), { say: say('eNoWallet') });
    prov = w; listen(w); said = '';
    const [a] = await w.request({ method: 'eth_requestAccounts' });
    await rightChain();
    // 切网络的时候可能换了账户，以现在的为准
    const [b] = await w.request({ method: 'eth_accounts' }).catch(() => []) || [];
    return me = said || String(b || a).toLowerCase();
  }
  async function rightChain() {
    const w = wallet(), want = '0x' + C.chainId.toString(16);
    const right = async () => BigInt(await w.request({ method: 'eth_chainId' })) === BigInt(want);
    if (await right()) return;
    try { await w.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: want }] }); }
    catch (e) {
      if (e.code !== 4902) throw e;
      await w.request({ method: 'wallet_addEthereumChain', params: [{ chainId: want, chainName: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: C.rpc }] });
    }
    // 有的钱包答应了却没切过去，再问一遍
    if (!await right()) throw Object.assign(new Error('chain'), { say: say('eChain') });
  }
  // 上链失败的收据不带原因：用同样的手续费上限重放一次，把原因问出来
  async function whyFailed(tx, hash, receipt) {
    const sent = await rpc('eth_getTransactionByHash', [hash]).catch(() => null);
    if (sent && BigInt(receipt.gasUsed) >= BigInt(sent.gas) * 98n / 100n) return Object.assign(new Error('out of gas'), { low: true });
    if (sent) try { await rpc('eth_call', [{ ...tx, gas: sent.gas }, 'latest']); } catch (e) { if (reverted(e)) return e; }
    return Object.assign(new Error('failed'), { say: say('eFailed') });
  }
  // 先在节点上试跑一遍，会失败的交易不让用户白签
  const TRIES = 90, count = (who, tag) => rpc('eth_getTransactionCount', [who, tag]).then(x => Number(BigInt(x)));
  // 上一笔没等到结果的：记下它的序号。这个序号没用掉之前，不让再发，免得同一笔做两次
  let stuck = null, used = { me: '', n: -1, at: 0 };
  const waiting = async () => { if (stuck && (stuck.me !== me || await count(me, 'latest') > stuck.n)) stuck = null; return !!stuck; };
  // once：做两次会多花钱的（存钱投票、付手续费），前一笔没结果就不让发，刷新过页面也认得出。取回、关自动续投不受影响
  async function sendData(to, data, value, once) {
    if (!C.live) throw Object.assign(new Error('not live'), { say: say('eNotLive') });
    const who = me, same = () => { if (!who || me !== who) throw Object.assign(new Error('switched'), { say: say('eSwitch'), close: true }); };
    same(); await rightChain();
    if (once && await waiting()) throw Object.assign(new Error('stuck'), { say: say('eHoldTx') });
    // 有的节点慢几秒：序号至少比这个页面上一笔成功的大 1
    const nth = async () => Math.max(await count(who, 'latest'), used.me === who ? used.n + 1 : 0);
    let n = await nth();
    if (once) for (let i = 0; ; i++) { if (await count(who, 'pending') <= n) break; if (i > 6) throw Object.assign(new Error('stuck'), { say: say('eHoldTx') }); await new Promise(f => setTimeout(f, 1500)); n = await nth(); }
    const tx = { from: who, to, data, ...(value ? { value: '0x' + BigInt(value).toString(16) } : {}) };
    // 刚做完上一笔的，节点可能慢一个块，看不到刚给的授权：多试几次再说不行
    for (let i = 0; ; i++) { try { await rpc('eth_call', [tx, 'latest']); break; } catch (e) { if (!reverted(e) || i > 4 || used.me !== who || Date.now() - used.at > 60000) throw e; await new Promise(f => setTimeout(f, 1500)); } }
    same();
    const hash = await wallet().request({ method: 'eth_sendTransaction', params: [{ ...tx, chainId: '0x' + C.chainId.toString(16) }] });
    for (let i = 0, gone = 0, seen = false; i < TRIES; i++) {
      const r = await rpc('eth_getTransactionReceipt', [hash]).catch(() => null);
      if (r) { used = { me: who, n, at: Date.now() }; if (BigInt(r.status) !== 1n) throw await whyFailed(tx, hash, r); return hash; }
      if (!seen) { const x = await rpc('eth_getTransactionByHash', [hash]).catch(() => null); if (x) { seen = true; n = Number(BigInt(x.nonce)); } }
      // 序号已经用掉，却一直查不到这一笔：多半在钱包里加速过，换了编号
      if (await count(who, 'latest').catch(() => 0) > n && ++gone > 7) break;
      await new Promise(f => setTimeout(f, 1500));
    }
    stuck = { me: who, n };
    throw Object.assign(new Error('pending'), { pending: true, say: say('ePending') });
  }
  // 要授权的地址不能只信一个公共节点：再用钱包自己的节点读一遍，对不上就停。刚开完户，有的节点会慢几秒，多等几次
  async function sure(to, sig, ...args) {
    for (let i = 0; i < 8; i++) {
      if (i) await new Promise(f => setTimeout(f, 1500));
      const mine = await one(to, sig, ...args), r = await wallet().request({ method: 'eth_call', params: [{ to, data: encode(sig, args) }, 'latest'] });
      if (mine && r && r !== '0x' && words(r)[0] === mine) return mine;
    }
    throw Object.assign(new Error('mismatch'), { mismatch: true });
  }
  const send = (to, sig, ...args) => sendData(to, encode(sig, args));
  const sendOnce = (to, sig, ...args) => sendData(to, encode(sig, args), 0n, true);

  const E8 = 100000000n;
  const toFab = v => Number(v) / 1e8;
  const fromFab = n => BigInt(Math.round(Number(n) * 100)) * E8 / 100n;
  return { SEL, LENS, drop, onSwitch: f => { onSwitch = f; }, waiting, sendOnce, reverted, rpc, words, read, one, sure, lens, addr, now, connect, send, sendData, encode, explain, toFab, fromFab, get me() { return me; }, hasWallet: () => !!wallet() };
})();
