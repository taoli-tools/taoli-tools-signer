import { mnemonicToSeed } from '@scure/bip39'
import {
  type Address,
  type CompiledTransactionMessage,
  createKeyPairSignerFromPrivateKeyBytes,
  getCompiledTransactionMessageCodec,
  getTransactionCodec,
  signTransaction,
  type Transaction,
  type TransactionWithLifetime,
} from '@solana/kit'
import slip10 from 'micro-key-producer/slip10.js'

import { TTSError } from '../error'
import type { Platform } from '../type'

const transactionCodec = getTransactionCodec()

const compiledTransactionMessageCodec = getCompiledTransactionMessageCodec()

export const SVM: Platform<Address> = async (mnemonic, passphrase) => {
  const seed = await mnemonicToSeed(mnemonic, passphrase)
  const { privateKey } = slip10.fromMasterSeed(seed).derive(`m/44'/501'/0'/0'`)
  const { address, keyPair } = await createKeyPairSignerFromPrivateKeyBytes(privateKey)

  return {
    address,
    async signTransaction(transaction) {
      const tx = transactionCodec.decode(transaction) as Transaction & TransactionWithLifetime

      const message = compiledTransactionMessageCodec.decode(tx.messageBytes)
      for (const programIndex of getProgramIndices(message)) {
        const programId = message.staticAccounts[programIndex]
        if (!programId || !allowlist.has(programId)) {
          throw new TTSError('Forbidden program')
        }
      }

      const signedTransaction = await signTransaction([keyPair], tx)
      return new Uint8Array(transactionCodec.encode(signedTransaction))
    },
  }
}

function getProgramIndices(message: CompiledTransactionMessage): number[] {
  switch (message.version) {
    case 'legacy':
    case 0:
      return message.instructions.map((instruction) => instruction.programAddressIndex)
    case 1:
      return message.instructionHeaders.map((header) => header.programAccountIndex)
    default:
      // Refuse message versions we can't inspect rather than signing them unchecked.
      throw new TTSError('Unsupported transaction version')
  }
}

const allowlist = new Set([
  'ComputeBudget111111111111111111111111111111',
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',

  // https://web3.okx.com/onchainos/dev-docs/trade/dex-smart-contract
  'proVF4pMXVaYqmy4NjniPh4pqKNfMmsihgd4wdkCX3u',

  // https://developers.jup.ag/docs/get-started/index
  'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',

  // https://web3.binance.com/en/dev-docs/catalog/web3-wallet/api/rest-api/trading-api
  'BinAnceLh73MadMEF4zdi47Q3FN2kfMuQHG3fzuhhbs5',
])
