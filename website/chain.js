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
    // BEM 换 FAB 要用的：代币授权，和 Uniswap 的授权合约 Permit2
    'allowance(address,address)': '0xdd62ed3e',
    'approve(address,address,uint160,uint48)': '0x87517c45',
    'allowance(address,address,address)': '0x927da105',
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
    if (refused(e)) return say('eNo');
    if (/timed out|abort|slow|Failed to fetch|NetworkError/i.test(s + e)) return say('eNode');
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
  // 用户在钱包里点了取消。是在哪一步取消的，由各自的地方说清楚：连接、切网络、交易不是一回事
  const deep = e => (typeof e === 'string' ? e : [e, e?.data, e?.error, e?.cause, e?.data?.originalError, e?.data?.cause].map(x => x?.message || '').join(' ')).trim();
  const NO = /user.{0,12}(reject|den|cancel|refus|declin)|(reject|den|cancel|refus|declin)\w* by (the )?user|^\W*((transaction|request|signature|popup|window|modal)\W+)?((was|is|has been)\W+)?(cancel|reject|cancell?ed|rejected|denied|closed)\W*$|\bclosed? (the )?(popup|modal|window)|取消|用户.{0,4}拒绝/i, codeOf = e => (/^-?\d+$/.test(e?.code) ? Number(e.code) : e?.code), refused = e => [4001, 5000].includes(codeOf(e)) || NO.test(deep(e));
  async function connect() {
    const w = window.ethereum || window.okxwallet;
    if (!w) throw Object.assign(new Error('no wallet'), { say: say('eNoWallet') });
    prov = w; listen(w); said = '';
    const [a] = await w.request({ method: 'eth_requestAccounts' }).catch(e => { if (refused(e)) return []; throw e; }) || [];
    if (!a) throw Object.assign(new Error('connect refused'), { say: say('eConnectCancel') });
    await rightChain();
    // 切网络的时候可能换了账户，以现在的为准
    const [b] = await w.request({ method: 'eth_accounts' }).catch(() => []) || [];
    return me = said || String(b || a).toLowerCase();
  }
  async function rightChain() {
    const w = wallet(), want = '0x' + C.chainId.toString(16);
    const right = async () => BigInt(await within(w.request({ method: 'eth_chainId' }), 8000)) === BigInt(want);
    if (await right()) return;
    try { await w.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: want }] }); }
    catch (e) {
      const stop = x => { if (refused(x)) throw Object.assign(new Error('chain refused'), { say: say('eChainCancel') }); throw x; };
      if (codeOf(e) !== 4902) stop(e);
      await w.request({ method: 'wallet_addEthereumChain', params: [{ chainId: want, chainName: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: C.rpc }] }).catch(stop);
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
  // ---- 一笔会动钱的签出去之前，先在这个浏览器里记一笔 ----
  // 钱包和节点说的都可能不准：加速过会换编号，超时不等于没发出去。记着签之前各有多少，事后照链上的数认，见 contract.js 的 judge
  // last：还没认出结果的那一笔，没认出来之前不让再签第二笔。swapped：换好了还没投的 FAB。按钱包分开记，别的标签页、刷新以后都认得
  const key = (k, who) => `tapecrew-${k}:${C.chainId}:${String(C.adapter).toLowerCase()}:${who}`, spare = new Map();
  const kept = (k, who = me) => { if (!who) return null; const x = key(k, who); if (spare.has(x)) return spare.get(x); try { return JSON.parse(localStorage.getItem(x)); } catch { return null; } };
  const keep = (k, v, who = me) => { const x = key(k, who); try { const s = v && JSON.stringify(v); if (v) localStorage.setItem(x, s); else localStorage.removeItem(x); if (v && localStorage.getItem(x) !== s) throw 0; spare.delete(x); } catch { if (v) spare.set(x, v); else spare.delete(x); /* 存不了，这次打开期间照样有效 */ } };
  const hold = k => Object.assign(new Error('hold'), { hold: k, close: true, plain: true, noLeft: true });
  // 说不清的：可能已经发出去了。交给 contract.js 去链上认
  const unsure = more => Object.assign(new Error('unsure'), { unsure: true, pending: true, say: say('ePending') }, more);
  // 钱包回了错。looks：先去链上看几眼，都没动静才照钱包说的算；给 0 的不信，当成可能已经发出去了
  // 标准的取消和「不认这个请求」看两眼，隔一个块；像是取消、手续费不够、钱包自己试跑没过的，多看几眼。别的说法一律不猜
  const UNFIT = [5700, 5710, 5740, 5750, 5760, 4100, 4200, -32601, -32602], sureNo = e => codeOf(e) === 4001 || UNFIT.includes(codeOf(e));
  const looksOf = e => sureNo(e) ? 2 : refused(e) || [3, -32002].includes(codeOf(e)) || /insufficient funds|underpriced|intrinsic gas|execution reverted/i.test(deep(e)) ? 3 : 0;
  // 见过的最高的块。慢的节点给的旧数不拿来下结论
  let top = 0, high = 0, onSent = () => {}, quit = null, shut = false; const saw = b => { const n = Number(BigInt(b || 0)); if (n > top) top = n; return n; };
  // 认结果用的那个块。back：退后几个，刚出的块不是每个节点都有；但不早于这个页面见过的收据
  async function snap(back = 0) { const n = Number(BigInt(await rpc('eth_blockNumber', []))); if (n < top) throw new Error('empty'); high = Math.max(high, n); const b = await rpc('eth_getBlockByNumber', ['0x' + Math.max(top, n - back).toString(16), false]); if (!b) throw new Error('empty'); return { tag: b.number, t: Number(BigInt(b.timestamp)) }; }
  // 等钱包回话。用户把确认框关了、钱包又一直不回话的，20 秒以后不再等
  // most：没有确认框可关的那几种（取回、关自动续投），最多等这么久
  const answer = (p, most) => { let a, b; return Promise.race([p, new Promise((_, no) => { const end = () => no(unsure({ mute: true, say: say('eMute') })); quit = () => { b = setTimeout(end, 20000); }; if (most) a = setTimeout(end, most); })]).finally(() => { clearTimeout(a); clearTimeout(b); quit = null; }); };
  // 钱包窗口弹出来之前用户就把确认框关了：不弹
  const open = () => { if (shut) throw Object.assign(new Error('stopped'), { say: say('eStop'), close: true, plain: true }); };
  // 在指定的那个块上读一个数。那里还没有合约，读到的是空的，给 null
  const allAt = async (tag, to, sig, ...args) => { const r = await rpc('eth_call', [{ to, data: encode(sig, args) }, tag]); return !r || r === '0x' ? null : words(r); };
  const oneAt = async (...a) => (await allAt(...a))?.[0] ?? null;

  // ---- 一次确认做完几步（EIP-5792）。钱包支持才用，不支持就照旧一笔一笔签 ----
  const isHash = h => /^0x[0-9a-f]{64}$/i.test(typeof h === 'string' ? h : ''), hexChain = () => '0x' + C.chainId.toString(16), within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('slow')), ms))]);
  const noBatch = new Set(); // 说过支持、真发的时候又说不行的钱包，这次打开期间不再试
  // 只问一声，不弹窗，不签名：在这条链上，能不能几步一起做，而且要么全成、要么全不成。ready：要先升级账户才行
  async function canBatch() {
    if (!me || noBatch.has(me)) return '';
    try {
      const r = await within(wallet().request({ method: 'wallet_getCapabilities', params: [me, [hexChain()]] }), 5000);
      const k = Object.keys(r || {}).find(x => { try { return BigInt(x) === BigInt(C.chainId); } catch { return false; } }), s = r?.[k]?.atomic?.status;
      return ['supported', 'ready'].includes(s) ? s : '';
    } catch { return ''; }
  }
  // 钱包怎么说这一批：ok 做成了，bad 没成（part：可能只做了一部分），wait 还不知道。回执可能是一个，也可能是一串
  async function batchState(id) {
    const s = await within(wallet().request({ method: 'wallet_getCallsStatus', params: [id] }), 3000), n = Number(s?.status), rs = [].concat(s?.receipts || []).filter(Boolean);
    const failed = r => ['0x0', '0', 0, false].includes(r.status), at = rs.reduce((m, r) => { try { return Math.max(m, Number(BigInt(r.blockNumber || 0))); } catch { return m; } }, 0);
    if (n >= 400 || rs.some(failed)) return { s: 'bad', at, part: (n >= 600 && n < 700) || s?.atomic === false };
    return { s: (n >= 200 && n < 300) || /^confirmed$/i.test(String(s?.status)) ? 'ok' : 'wait', at };
  }
  // calls：[[地址, 数据], …]。note：这一批的记录。peek：钱包一直不给结果时，隔一会儿自己去链上看一眼成了没有
  async function sendBatch(calls, note, peek) {
    if (!C.live) throw Object.assign(new Error('not live'), { say: say('eNotLive') });
    const who = me, same = () => { if (!who || me !== who) throw Object.assign(new Error('switched'), { say: say('eSwitch'), close: true }); };
    same(); await rightChain(); if (kept('last', who)) throw hold(kept('last', who));
    let n = await count(who, 'pending'); if (await waiting() || n > await count(who, 'latest')) throw Object.assign(new Error('stuck'), { say: say('eHoldTx') });
    same(); open(); let id; if (kept('last', who)) throw hold(kept('last', who)); keep('last', note = { ...note, n }, who);
    try {
      const r = await answer(wallet().request({ method: 'wallet_sendCalls', params: [{ version: '2.0.0', from: who, chainId: hexChain(), atomicRequired: true, calls: calls.map(([to, data]) => ({ to, data, value: '0x0' })) }] }));
      id = typeof r === 'string' ? r : r?.id;
    } catch (e) {
      if (e?.unsure) throw e; const looks = looksOf(e), sure = sureNo(e);
      // 只认错误代码，不认文字：「not found」一类的话，做成了也可能这么回
      if (UNFIT.includes(codeOf(e))) throw unsure({ looks, sure, as: Object.assign(new Error('no batch'), { noBatch: true, who, say: say('eNoBatch') }) });
      // 有的钱包自己先试跑，跑不通就直接报错
      if (reverted({ rpc: e }) || /revert/i.test(JSON.stringify(e?.data) || '')) throw unsure({ bad: true });
      throw unsure(looks ? { looks, sure, as: e } : {});
    }
    if (!id) throw unsure();
    keep('last', { ...note, id }, who); onSent();
    for (let i = 0, t = Date.now(); i < TRIES && Date.now() - t < 150000; i++) {
      const s = await batchState(id).catch(() => ({ s: 'wait' })); if (s.at && s.at < Math.max(top, high) + 1000) saw(s.at); // 离谱的块号不认
      if (s.s === 'ok') { used = { me: who, n: await count(who, 'latest').catch(() => 1) - 1, at: Date.now() }; return; }
      if (s.s === 'bad') throw unsure({ bad: true, part: s.part });
      if (i % 5 === 4 && await peek().catch(() => false)) return;
      await new Promise(f => setTimeout(f, 1500));
    }
    throw unsure();
  }

  // 先在节点上试跑一遍，会失败的交易不让用户白签
  const TRIES = 90, count = (who, tag) => rpc('eth_getTransactionCount', [who, tag]).then(x => Number(BigInt(x)));
  // 开户、授权这些做两次也不多花钱的，上一笔没等到结果：记下它的序号。这个序号没用掉之前，不让再发
  let stuck = null, used = { me: '', n: -1, at: 0 };
  const waiting = async () => { if (stuck && (stuck.me !== me || await count(me, 'latest') > stuck.n)) stuck = null; return !!stuck; };
  // once：前一笔没结果就不让发。取回、关自动续投不受影响。note：会动钱的（兑换、存钱投票）带着一份记录。成功给收据
  async function sendData(to, data, value, once, note) {
    if (!C.live) throw Object.assign(new Error('not live'), { say: say('eNotLive') });
    const who = me, same = () => { if (!who || me !== who) throw Object.assign(new Error('switched'), { say: say('eSwitch'), close: true }); };
    same(); await rightChain();
    if (once && kept('last', who)) throw hold(kept('last', who));
    if (once && await waiting()) throw Object.assign(new Error('stuck'), { say: say('eHoldTx') });
    // 有的节点慢几秒：序号至少比这个页面上一笔成功的大 1
    const nth = async () => Math.max(await count(who, 'latest'), used.me === who ? used.n + 1 : 0);
    let n = await nth();
    if (once) for (let i = 0; ; i++) { if (await count(who, 'pending') <= n) break; if (i > 6) throw Object.assign(new Error('stuck'), { say: say('eHoldTx') }); await new Promise(f => setTimeout(f, 1500)); n = await nth(); }
    const tx = { from: who, to, data, ...(value ? { value: '0x' + BigInt(value).toString(16) } : {}) };
    // 刚做完上一笔的，节点可能慢一个块，看不到刚给的授权：多试几次再说不行
    for (let i = 0; ; i++) { try { await rpc('eth_call', [tx, 'latest']); break; } catch (e) { if (!reverted(e) || i > 4 || used.me !== who || Date.now() - used.at > 60000) throw e; await new Promise(f => setTimeout(f, 1500)); } }
    same(); open(); let hash; const mark = v => note && keep('last', v, who), ours = () => { const k = note && kept('last', who); return !!k && k.t === note.t && k.kind === note.kind; };
    if (once && kept('last', who)) throw hold(kept('last', who)); mark({ ...note, n });
    try { hash = await answer(wallet().request({ method: 'eth_sendTransaction', params: [{ ...tx, chainId: '0x' + C.chainId.toString(16) }] }), once ? 0 : 120000); }
    catch (e) { if (e?.unsure || !note) throw e; const looks = looksOf(e); throw unsure(looks ? { looks, sure: sureNo(e), as: e } : {}); }
    // 回的不是交易编号，查不了：不存，照链上的数认
    if (!isHash(hash)) throw unsure();
    mark({ ...note, n, hash }); onSent();
    for (let i = 0, gone = 0, seen = false, from = Date.now(); i < TRIES && Date.now() - from < 150000; i++) {
      const r = await within(rpc('eth_getTransactionReceipt', [hash]), 8000).catch(() => null);
      if (r) { saw(r.blockNumber); used = { me: who, n, at: Date.now() }; if (BigInt(r.status) !== 1n) { if (ours()) mark(null); throw await whyFailed(tx, hash, r); } return r; }
      if (!seen) { const x = await within(rpc('eth_getTransactionByHash', [hash]), 8000).catch(() => null); if (x) { seen = true; n = Number(BigInt(x.nonce)); if (ours()) mark({ ...note, n, hash, seen }); } }
      // 序号已经用掉，却一直查不到这一笔：多半在钱包里加速过，换了编号
      if (await within(count(who, 'latest'), 8000).catch(() => 0) > n && ++gone > 7) break;
      await new Promise(f => setTimeout(f, 1500));
    }
    if (!note) stuck = { me: who, n };
    throw unsure();
  }
  // 要授权的地址不能只信一个公共节点：再用钱包自己的节点读一遍，对不上就停。刚开完户，有的节点会慢几秒，多等几次
  const sure = (to, sig, ...args) => sureAs(null, to, sig, ...args);
  // from：以谁的身份读。还没开户的，用自己的身份把开户试跑一遍，读出将要开出来的账户地址
  async function sureAs(from, to, sig, ...args) {
    const tx = { ...(from ? { from } : {}), to, data: encode(sig, args) };
    for (let i = 0; i < 8; i++) {
      if (i) await new Promise(f => setTimeout(f, 1500));
      const mine = words(await rpc('eth_call', [tx, 'latest']))[0], r = await within(wallet().request({ method: 'eth_call', params: [tx, 'latest'] }), 8000);
      if (mine && r && r !== '0x' && words(r)[0] === mine) return mine;
    }
    throw Object.assign(new Error('mismatch'), { mismatch: true });
  }
  // 同一个问题，再问一遍钱包自己的节点
  const ownCall = async (to, data) => { const r = await within(wallet().request({ method: 'eth_call', params: [{ to, data }, 'latest'] }), 8000); if (!r || r === '0x') throw new Error('empty'); return words(r); };
  // 要写进交易里的截止时间：公共节点和钱包的节点各问一次，取早的那个，不让一个报错时间的节点把期限拉长
  const ownNow = () => within(wallet().request({ method: 'eth_getBlockByNumber', params: ['latest', false] }), 8000).then(x => Number(BigInt(x.timestamp)));
  const nowSure = async () => { const a = await now(), b = await ownNow().catch(() => a); return Math.min(a, b); };
  const send = (to, sig, ...args) => sendData(to, encode(sig, args));
  const sendOnce = (to, sig, ...args) => sendData(to, encode(sig, args), 0n, true);

  const E8 = 100000000n;
  const toFab = v => Number(v) / 1e8;
  const fromFab = n => BigInt(Math.round(Number(n) * 100)) * E8 / 100n;
  return { SEL, LENS, drop, onSwitch: f => { onSwitch = f; }, onSent: f => { onSent = f; }, begin: () => { shut = false; }, quit: () => { shut = true; quit?.(); }, isHash, ownNow, waiting, kept, keep, count, snap, oneAt, allAt, saw, noBatch: who => noBatch.add(who), rightChain, canBatch, sendBatch, sendOnce, reverted, rpc, words, read, one, sure, sureAs, ownCall, lens, addr, now, nowSure, connect, send, sendData, encode, explain, toFab, fromFab, get me() { return me; }, hasWallet: () => !!wallet() };
})();
