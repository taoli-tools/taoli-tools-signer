import { HDKey } from '@scure/bip32'
import { mnemonicToSeed } from '@scure/bip39'
import { mapKeys } from 'remeda'
import {
  type Address,
  decodeFunctionData,
  erc20Abi,
  type Hex,
  fromHex,
  getAddress,
  parseAbi,
  parseTransaction,
  toHex,
} from 'viem'
import { hdKeyToAccount } from 'viem/accounts'
import {
  arbitrum,
  arc,
  aurora,
  avalanche,
  base,
  blast,
  bsc,
  celo,
  confluxESpace,
  cronos,
  mainnet as ethereum,
  fantom,
  gnosis,
  hyperEvm,
  ink,
  kaia,
  katana,
  linea,
  manta,
  mantle,
  merlin,
  metis,
  monad,
  okc,
  opBNB,
  optimism,
  plasma,
  polygon,
  polygonZkEvm,
  robinhood,
  scroll,
  soneium,
  sonic,
  unichain,
  worldchain,
  xLayer,
  zetachain,
  zksync,
  zora,
  megaeth,
  tempo,
} from 'viem/chains'

import { TTSError } from '../error'
import type { Platform } from '../type'

const pharos = { id: 1672 }
const elysium = { id: 99901 }

export const EVM: Platform<Address> = async (mnemonic, passphrase) => {
  const seed = await mnemonicToSeed(mnemonic, passphrase)
  const account = hdKeyToAccount(HDKey.fromMasterSeed(seed))

  return {
    address: account.address,
    async signTransaction(transaction) {
      const tx = parseTransaction(toHex(transaction))

      if (!tx.data || !tx.to) {
        throw new TTSError('Invalid transaction')
      }

      // Blob and EIP-7702 transactions carry extra authority we never need for a swap.
      if (tx.type !== 'legacy' && tx.type !== 'eip2930' && tx.type !== 'eip1559') {
        throw new TTSError('Forbidden transaction type')
      }

      // Without EIP-155 replay protection one signature is valid on every chain.
      const { chainId } = tx
      if (!chainId) {
        throw new TTSError('Missing chain id')
      }

      if (tx.value && tx.value !== BigInt(0)) {
        throw new TTSError('Forbidden value')
      }

      const to = getAddress(tx.to)
      if (allowlist[to]?.has(chainId)) {
        if (permit2s.has(to)) {
          assertPermit2Approval(tx.data, chainId)
        }
      } else {
        let data
        try {
          data = decodeFunctionData({ abi: erc20Abi, data: tx.data })
        } catch {
          throw new TTSError('Forbidden to')
        }
        if (data.functionName !== 'approve' || !allowlist[getAddress(data.args[0])]?.has(chainId)) {
          throw new TTSError('Forbidden approval')
        }
      }

      const signedTransaction = await account.signTransaction(tx)
      return fromHex(signedTransaction, 'bytes')
    },
  }
}

const permit2Abi = parseAbi([
  'function approve(address token, address spender, uint160 amount, uint48 expiration)',
])

/**
 * Permit2 holds the allowance of every token approved to it, so it may only pass that allowance on
 * to an allowlisted router. Its transferFrom, permit and the rest are refused: with them the caller
 * could move the tokens straight to an address of its own.
 */
function assertPermit2Approval(data: Hex, chainId: number) {
  let spender: Address
  try {
    ;[, spender] = decodeFunctionData({ abi: permit2Abi, data }).args
  } catch {
    throw new TTSError('Forbidden function')
  }
  if (permit2s.has(getAddress(spender)) || !allowlist[getAddress(spender)]?.has(chainId)) {
    throw new TTSError('Forbidden approval')
  }
}

const allowlist: Record<Address, Set<number>> = mapKeys(
  {
    // https://web3.okx.com/onchainos/dev-docs/trade/dex-smart-contract#dex-router
    '0x8feab81d36e7576107d5de0758c1b839be31b4f6': new Set([ethereum.id]),
    // Also the token approval address on Ink
    '0xd72f9af181a0eb1b8550a00124ecdb71bb758c89': new Set([
      sonic.id,
      fantom.id,
      manta.id,
      zetachain.id,
      merlin.id,
      plasma.id,
      ink.id,
    ]),
    '0x46eDEcEa0228f04Ab88dC34BE98314863bA40bE0': new Set([zksync.id]),
    '0x1f5b43127414e36c31ecb5ff5567262997cd24d0': new Set([optimism.id]),
    '0x3c4829196bfadff4394726b45159aeaac6fcd41c': new Set([polygon.id]),
    '0x5994814f2c4040b863a0125a45de152a8c2a4dec': new Set([bsc.id]),
    '0xab96dcfa7a7d669d9bf5918fab8641479973dd0a': new Set([avalanche.id]),
    '0x09f94b5fc68e227c323a6fbae3bd98c97fd8c849': new Set([arbitrum.id]),
    '0xdfcb0cecc10e78f3f3749f3f3d3ee4047b2c9829': new Set([linea.id]),
    '0x7ae91b984da4795d9fd88419d051d0842f8d3677': new Set([confluxESpace.id]),
    '0x67d03631fe51b741c0c00c4e16eb662ac84381df': new Set([base.id]),
    '0x472fc4f7fd3c9f06f0b8637c5505815ac80938ad': new Set([mantle.id, metis.id, blast.id]),
    '0x6148d68ec192df0a7d36d97bdabbebb014c69938': new Set([scroll.id]),
    '0x7c5bee2a8091c3ef39072f64f18fac913060aeaf': new Set([xLayer.id]),
    '0xe3dab8bf5187f9b4e8e89ff5414d7cf71e2c82e1': new Set([unichain.id]),
    '0xc86fb5bf6bfde081fd627c639c05e70d23cf7717': new Set([cronos.id]),
    '0xc1c76e784db8d68585fb608ce68fc5dcff14000e': new Set([monad.id]),
    '0x974d1cf6ffa4fce5a4d62955afc02f45aac29f35': new Set([pharos.id]),
    '0xb193874f0c77948d2bcfec2efaf8bc65b4c2ca89': new Set([hyperEvm.id]),
    '0x6e2a35a7ad683cf634d91492d73bb7ff774c6919': new Set([robinhood.id]),
    '0x8f98a825ac89501afe33299ddb561829a24c0cc4': new Set([ink.id]),
    '0x91Ab9c4B07f479D48b60AEFE8F7E31B3760C88c1': new Set([elysium.id]),

    // DEX Router Addresses for OKX DEX used in signing exactOut transactions
    '0xa875Fb2204cE71679BE054d97f7fAFFeb6536D67': new Set([ethereum.id]),
    '0x77449Ff075C0A385796Da0762BCB46fd5cc884c6': new Set([base.id]),
    '0x5cb43Bae4f36E2f9f858232B4Dce0dbE27bb85e3': new Set([bsc.id]),
    '0x9736d9a45115E33411390EbD54e5A5C3A6E25aA6': new Set([arbitrum.id]),

    // https://web3.okx.com/onchainos/dev-docs/trade/dex-smart-contract#token-approval
    '0x40aA958dd87FC8305b97f2BA922CDdCa374bcD7f': new Set([ethereum.id, avalanche.id]),
    '0xd321ab5589d3e8fa5df985ccfef625022e2dd910': new Set([sonic.id]),
    '0xc67879F4065d3B9fe1C09EE990B891Aa8E3a4c2f': new Set([zksync.id]),
    '0x68D6B739D2020067D1e2F713b999dA97E4d54812': new Set([optimism.id, confluxESpace.id]),
    '0x3B86917369B83a6892f553609F3c2F439C184e31': new Set([polygon.id]),
    '0x2c34A2Fb1d0b4f55de51E1d0bDEfaDDce6b7cDD6': new Set([bsc.id]),
    '0x70cBb871E8f30Fc8Ce23609E9E0Ea87B6b222F58': new Set([
      okc.id,
      fantom.id,
      arbitrum.id,
      cronos.id,
    ]),
    '0x57df6092665eb6058DE53939612413ff4B09114E': new Set([
      linea.id,
      base.id,
      mantle.id,
      scroll.id,
      manta.id,
      metis.id,
      polygonZkEvm.id,
    ]),
    '0x5fD2Dc91FF1dE7FF4AEB1CACeF8E9911bAAECa68': new Set([blast.id]),
    '0x03B5ACdA01207824cc7Bc21783Ee5aa2B8d1D2fE': new Set([zetachain.id]),
    '0x8b773D83bc66Be128c60e07E17C8901f7a64F000': new Set([merlin.id, xLayer.id]),
    '0x2e28281Cf3D58f475cebE27bec4B8a23dFC7782c': new Set([unichain.id]),
    '0x9FD43F5E4c24543b2eBC807321E58e6D350d6a5A': new Set([plasma.id]),
    '0xf534A8a1CAD0543Cd6438f7534CA3486c01998d4': new Set([monad.id]),
    '0x78466A1488f1883d71cFddd1c621351572dE0a1C': new Set([pharos.id]),
    '0x56e6983D59bF472Ced0E63966A14d94A3A291589': new Set([hyperEvm.id]),
    '0x42170295F1173c9e5874ea9d00c6d137E1a4f53d': new Set([robinhood.id]),
    '0xA32f4EC37de04ACcBB6303bC6f8C7056ed1cfefA': new Set([elysium.id]),

    // https://web3.binance.com/en/dev-docs/catalog/web3-wallet/api/rest-api/trading-api
    // Router and token approval share one address, deployed at the same address on every chain
    '0xB44446b0c8E56988c34f7Ff73Ae904982b5FdDA5': new Set([
      ethereum.id,
      optimism.id,
      bsc.id,
      polygon.id,
      monad.id,
      sonic.id,
      robinhood.id,
      base.id,
      plasma.id,
      arbitrum.id,
      avalanche.id,
      linea.id,
      scroll.id,
      katana.id,
    ]),

    // https://portal.1inch.dev/documentation/contracts/aggregation-protocol/aggregation-introduction
    '0x111111125421cA6dc452d289314280a0f8842A65': new Set([
      arbitrum.id,
      aurora.id,
      avalanche.id,
      bsc.id,
      base.id,
      ethereum.id,
      fantom.id,
      gnosis.id,
      kaia.id,
      linea.id,
      optimism.id,
      polygon.id,
    ]),
    '0x6fd4383cB451173D5f9304F041C7BCBf27d561fF': new Set([zksync.id]),

    // https://developers.uniswap.org/docs/protocols/v2/deployments
    '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D': new Set([ethereum.id]),
    '0x284f11109359a7e1306c3e447ef14d38400063ff': new Set([unichain.id]),
    '0x4752ba5dbc23f44d87826276bf6fd6b1c372ad24': new Set([
      arbitrum.id,
      avalanche.id,
      bsc.id,
      base.id,
    ]),
    '0x4A7b5Da61326A6379179b40d00F57E5bbDC962c2': new Set([optimism.id]),
    '0xedf6066a2b290C185783862C7F4776A2C8077AD1': new Set([polygon.id]),
    '0xBB66Eb1c5e875933D44DAe661dbD80e5D9B03035': new Set([blast.id]),
    '0xa00F34A632630EFd15223B1968358bA4845bEEC7': new Set([zora.id]),
    '0x541aB7c31A119441eF3575F6973277DE0eF460bd': new Set([worldchain.id]),
    '0x4b2ab38dbf28d31d467aa8993f6c2585981d6804': new Set([monad.id]),
    // Also the latest UniversalRouter on Tempo, at the same address
    '0x182a927119d56008d921126764bf884221b10f59': new Set([xLayer.id, tempo.id]),
    '0xb73055db2B3A3EaE87a331DD88e4a80b43602690': new Set([megaeth.id]),
    '0x0FBac3c46F6F83B44C7fb4EA986d7309C701D73E': new Set([tempo.id]),
    '0x89e5DB8B5aA49aA85AC63f691524311AEB649eba': new Set([robinhood.id]),

    // https://developers.uniswap.org/docs/protocols/v3/deployments
    '0xbb00FF08d01D300023C629E8fFfFcb65A5a578cE': new Set([avalanche.id]),
    '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45': new Set([
      arbitrum.id,
      ethereum.id,
      optimism.id,
      polygon.id,
    ]),
    '0xB971eF87ede563556b2ED4b1C0b0019111Dd85d2': new Set([bsc.id]),
    '0x2626664c2603336E57B271c5C0b26F421741e481': new Set([base.id]),
    '0x99c56385daBCE3E81d8499d0b8d0257aBC07E8A3': new Set([zksync.id]),
    '0x73855d06DE49d0fe4A9c42636Ba96c62da12FF9C': new Set([unichain.id]),
    '0x549FEB8c9bd4c12Ad2AB27022dA12492aC452B66': new Set([blast.id]),
    '0x5615CDAb10dc425a742d643d949a7F474C01abc4': new Set([celo.id]),
    '0x091AD9e2e6e5eD44c1c66dB50e49A601F9f36cF6': new Set([worldchain.id]),
    '0x7De04c96BE5159c3b5CeffC82aa176dc81281557': new Set([zora.id]),
    '0xcaf681a66d020601342297493863e78c959e5cb2': new Set([robinhood.id]),
    '0x48020De9208baFC183F5CAd5118FFbe8f0F913F5': new Set([megaeth.id]),
    '0xfE31F71C1b106EAc32F1A19239c9a9A72ddfb900': new Set([monad.id]),
    '0x7e9D53081e961201837336BcD81f52aE92691a8f': new Set([tempo.id]),
    '0x4f0C28f5926AFDA16bf2506D5D9e57Ea190f9bcA': new Set([xLayer.id]),

    // https://developers.uniswap.org/deployments.json: the latest UniversalRouter on each chain,
    // v2.2 where it is deployed and v2.1.2 elsewhere
    '0xab863E752Bf67D8DCDD929EaAe9Be9dc83Fb3BbB': new Set([ethereum.id]),
    '0xBE2257d1aAfBE6B73F67A9ac971C2F0B344Bb3c5': new Set([base.id]),
    '0x315e413A11AB0df498eF83873012430ca36638Ae': new Set([ink.id]),
    '0xD1b797D92d87B688193A2B976eFc8D577D204343': new Set([unichain.id]),
    '0xC09255D86DB563cBc11C2fCf4a0C512e160111B4': new Set([optimism.id]),
    '0x2d01411773c8C24805306E89A41F7855C3c4Fe65': new Set([arbitrum.id]),
    '0xDc264714F68d84CF29BC605589405E78bDBE7C9f': new Set([polygon.id, bsc.id, linea.id]),
    '0xF025e0Fe9E331A0eF05c2ad3C4E9C64b625cda6f': new Set([worldchain.id, zora.id]),
    '0x661E93cca42AfacB172121EF892830cA3b70F08d': new Set([avalanche.id, soneium.id]),
    '0xe2023F3FA515cF070e07fD9d51c1d236e07843f4': new Set([celo.id]),
    '0x1cd182C94fcF42277B80DBB9060F88024809E61E': new Set([xLayer.id]),
    '0xa6CE4F10d83dBdDAc17E68e1837ca9cE6a1b596e': new Set([monad.id]),
    '0xAedd1CF4C14e833140A61E9C0d2b73a64795c823': new Set([megaeth.id]),
    '0x204FAca1764B154221e35c0d20aBb3c525710498': new Set([robinhood.id]),
    '0x8702463e73f74d0b6765aBceb314Ef07aCb92650': new Set([arc.id]),
    '0x000000000022D473030F116dDEE9F6B43aC78BA3': new Set([
      ethereum.id,
      unichain.id,
      optimism.id,
      base.id,
      arbitrum.id,
      polygon.id,
      zora.id,
      worldchain.id,
      xLayer.id,
      ink.id,
      soneium.id,
      avalanche.id,
      bsc.id,
      celo.id,
      monad.id,
      megaeth.id,
      tempo.id,
      robinhood.id,
      linea.id,
      arc.id,
    ]),

    // https://developer.pancakeswap.finance/contracts/v2/addresses
    '0x10ED43C718714eb63d5aA57B78B54704E256024E': new Set([bsc.id]),
    '0xEfF92A263d31888d860bD50809A8D171709b7b1c': new Set([ethereum.id]),
    '0x8cFe327CEc66d1C090Dd72bd0FF11d690C33a2Eb': new Set([
      polygonZkEvm.id,
      arbitrum.id,
      linea.id,
      base.id,
      opBNB.id,
      robinhood.id,
    ]),
    '0x5aEaF2883FBf30f3D62471154eDa3C0c1b05942d': new Set([zksync.id]),
    '0xB1Bc24c34e88f7D43D5923034E3a14B24DaACfF9': new Set([monad.id]),

    // https://developer.pancakeswap.finance/contracts/v3/addresses
    '0x1b81D678ffb9C0263b24A97847620C99d213eB14': new Set([
      bsc.id,
      ethereum.id,
      polygonZkEvm.id,
      arbitrum.id,
      linea.id,
      base.id,
      opBNB.id,
      monad.id,
      robinhood.id,
    ]),
    '0xD70C70AD87aa8D45b8D59600342FB3AEe76E3c68': new Set([zksync.id]),

    // https://developer.pancakeswap.finance/contracts/infinity/resources/addresses
    '0xd9c500dff816a1da21a48a732d3498bf09dc9aeb': new Set([bsc.id, base.id]),
    '0x57fc55F719DF19B4b90A03F9D78E1177D002E504': new Set([robinhood.id]),

    // https://developer.pancakeswap.finance/contracts/permit2/addresses
    '0x31c2F6fcFf4F8759b3Bd5Bf0e1084A055615c768': new Set([
      bsc.id,
      ethereum.id,
      arbitrum.id,
      base.id,
      linea.id,
      opBNB.id,
      polygonZkEvm.id,
      scroll.id,
      robinhood.id,
    ]),
    '0x686FD50007EaA636F01154d660b96110B6bFe351': new Set([zksync.id]),

    // https://github.com/aerodrome-finance/contracts#deployment-1
    '0xcF77a3Ba9A5CA399B7c97c74d54e5b1Beb874E43': new Set([base.id]),
  },
  (key) => getAddress(key),
)

// Uniswap's Permit2, and PancakeSwap's on most chains and on zkSync
const permit2s = new Set<Address>([
  '0x000000000022D473030F116dDEE9F6B43aC78BA3',
  '0x31c2F6fcFf4F8759b3Bd5Bf0e1084A055615c768',
  '0x686FD50007EaA636F01154d660b96110B6bFe351',
])
