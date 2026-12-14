import { describe, expect, test } from 'bun:test'

import {
  type Address,
  encodeFunctionData,
  erc20Abi,
  fromHex,
  parseAbi,
  type Hex,
  serializeTransaction,
  type TransactionSerializable,
} from 'viem'

import { EVM } from './evm'

const mnemonic = 'test test test test test test test test test test test junk'
const signer = await EVM(mnemonic)

const USDC: Address = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const PERMIT2: Address = '0x000000000022D473030F116dDEE9F6B43aC78BA3'

function serialize(tx: TransactionSerializable) {
  return fromHex(serializeTransaction(tx), 'bytes')
}

export function sign(to: Address, data: Hex, overrides: Partial<TransactionSerializable> = {}) {
  return signer.signTransaction(
    serialize({
      chainId: 1,
      nonce: 0,
      gas: 300_000n,
      maxFeePerGas: 1n,
      maxPriorityFeePerGas: 1n,
      to,
      data,
      ...overrides,
    } as TransactionSerializable),
  )
}

export async function rejection(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    return (error as Error).message
  }
  return undefined
}

const approvePermit2 = encodeFunctionData({
  abi: erc20Abi,
  functionName: 'approve',
  args: [PERMIT2, 1n],
})

describe('transaction envelope', () => {
  test('signs an approval to an allowlisted spender', async () => {
    expect(await rejection(sign(USDC, approvePermit2))).toBeUndefined()
  })

  test('rejects legacy transactions without a chain id', async () => {
    const tx = serialize({ nonce: 0, gas: 100_000n, gasPrice: 1n, to: USDC, data: approvePermit2 })
    expect(await rejection(signer.signTransaction(tx))).toBe('Missing chain id')
  })

  test('signs legacy transactions with a chain id', async () => {
    expect(
      await rejection(
        sign(USDC, approvePermit2, {
          type: 'legacy',
          gasPrice: 1n,
          maxFeePerGas: undefined,
          maxPriorityFeePerGas: undefined,
        }),
      ),
    ).toBeUndefined()
  })

  test('rejects EIP-7702 transactions', async () => {
    const message = await rejection(
      sign(USDC, approvePermit2, {
        authorizationList: [
          {
            address: PERMIT2,
            chainId: 1,
            nonce: 0,
            r: '0x01',
            s: '0x01',
            yParity: 0,
          },
        ],
      }),
    )
    expect(message).toBe('Forbidden transaction type')
  })

  test('rejects native value', async () => {
    expect(await rejection(sign(USDC, approvePermit2, { value: 1n }))).toBe('Forbidden value')
  })

  test('reports a forbidden approval spender', async () => {
    const data = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'approve',
      args: ['0x000000000000000000000000000000000000dEaD', 1n],
    })
    expect(await rejection(sign(USDC, data))).toBe('Forbidden approval')
  })

  test('rejects ERC20 transfers', async () => {
    const data = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'transfer',
      args: ['0x000000000000000000000000000000000000dEaD', 1n],
    })
    expect(await rejection(sign(USDC, data))).toBe('Forbidden approval')
  })
})

const ATTACKER: Address = '0x000000000000000000000000000000000000dEaD'
const UNIVERSAL_ROUTER: Address = '0xab863E752Bf67D8DCDD929EaAe9Be9dc83Fb3BbB'
const PANCAKE_PERMIT2: Address = '0x31c2F6fcFf4F8759b3Bd5Bf0e1084A055615c768'

const permit2Abi = parseAbi([
  'function approve(address token, address spender, uint160 amount, uint48 expiration)',
  'function transferFrom(address from, address to, uint160 amount, address token)',
])

const permit2Approve = (spender: Address) =>
  encodeFunctionData({ abi: permit2Abi, functionName: 'approve', args: [USDC, spender, 1n, 1] })

describe('permit2', () => {
  test('approves an allowlisted router', async () => {
    expect(await rejection(sign(PERMIT2, permit2Approve(UNIVERSAL_ROUTER)))).toBeUndefined()
  })

  test('refuses any other spender', async () => {
    // The last one is Ethereum's Universal Router v2.0, replaced by v2.2.
    for (const spender of [
      ATTACKER,
      PERMIT2,
      PANCAKE_PERMIT2,
      '0x66a9893cc07d91d95644aedd05d03f95e1dba8af',
    ] as const) {
      expect(await rejection(sign(PERMIT2, permit2Approve(spender)))).toBe('Forbidden approval')
    }
  })

  test('refuses a router that is not deployed on the chain', async () => {
    expect(await rejection(sign(PERMIT2, permit2Approve(UNIVERSAL_ROUTER), { chainId: 56 }))).toBe(
      'Forbidden approval',
    )
  })

  test('approves the latest routers on Arc and Linea, and PancakeSwap on Robinhood', async () => {
    const routers: [Address, Address, number][] = [
      [PERMIT2, '0x8702463e73f74d0b6765aBceb314Ef07aCb92650', 5042],
      [PERMIT2, '0xDc264714F68d84CF29BC605589405E78bDBE7C9f', 59144],
      [PANCAKE_PERMIT2, '0x57fc55F719DF19B4b90A03F9D78E1177D002E504', 4663],
    ]
    for (const [permit2, router, chainId] of routers) {
      expect(await rejection(sign(permit2, permit2Approve(router), { chainId }))).toBeUndefined()
      // Taoli Tools first approves the token to Permit2 itself.
      const approve = encodeFunctionData({
        abi: erc20Abi,
        functionName: 'approve',
        args: [permit2, 1n],
      })
      expect(await rejection(sign(USDC, approve, { chainId }))).toBeUndefined()
    }
  })

  test('refuses transferFrom on either Permit2', async () => {
    const data = encodeFunctionData({
      abi: permit2Abi,
      functionName: 'transferFrom',
      args: [ATTACKER, ATTACKER, 1n, USDC],
    })
    expect(await rejection(sign(PERMIT2, data))).toBe('Forbidden function')
    expect(await rejection(sign(PANCAKE_PERMIT2, data))).toBe('Forbidden function')
  })
})
