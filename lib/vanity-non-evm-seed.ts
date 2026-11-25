// lib/vanity-non-evm-seed.ts — 12-word BIP-39 seed derivation and re-derivation verification for all 8 non-EVM Vanity chains
import { mnemonicToSeedSync } from '@scure/bip39'
import { addressFromPrivateKeyBytes, BITCOIN_DEFAULT_PATHS, type BitcoinAddressType } from '@/lib/btc'
import { deriveSlip0010Ed25519Seed, SOLANA_DEFAULT_PATH, solanaAccountFromSeedBytes } from '@/lib/chains/solana'
import {
  APTOS_DEFAULT_PATH, aptosAccountFromPrivateKeyBytes, deriveSlip0010Ed25519Key,
  SUI_DEFAULT_PATH, suiAccountFromPrivateKeyBytes,
} from '@/lib/chains/sui-aptos'
import { TRON_DEFAULT_PATH, tronAccountFromPrivateKeyBytes } from '@/lib/chains/tron'
import { deriveBip39SeedsBatch32, getCachedParentHdKey } from '@/lib/fast-bip39-seed'
import {
  matchBase58Address,
  type Base58PlacementMode,
  type Base58VanityChain,
} from '@/lib/vanity-base58'

export const NON_EVM_SEED_PATHS: Record<Base58VanityChain, string> = {
  'bitcoin-p2wpkh': BITCOIN_DEFAULT_PATHS.p2wpkh.replace('{index}', '0'),
  'bitcoin-p2tr': BITCOIN_DEFAULT_PATHS.p2tr.replace('{index}', '0'),
  'bitcoin-p2pkh': BITCOIN_DEFAULT_PATHS.p2pkh.replace('{index}', '0'),
  'bitcoin-p2sh': BITCOIN_DEFAULT_PATHS['p2sh-p2wpkh'].replace('{index}', '0'),
  solana: SOLANA_DEFAULT_PATH,
  tron: TRON_DEFAULT_PATH,
  sui: SUI_DEFAULT_PATH,
  aptos: APTOS_DEFAULT_PATH,
}

const btcAddrTypeForVanity = (chain: Base58VanityChain): BitcoinAddressType | null => {
  if (chain === 'bitcoin-p2wpkh') return 'p2wpkh'
  if (chain === 'bitcoin-p2tr') return 'p2tr'
  if (chain === 'bitcoin-p2pkh') return 'p2pkh'
  if (chain === 'bitcoin-p2sh') return 'p2sh-p2wpkh'
  return null
}

export const deriveNonEvmFromSeed64 = (
  seed64: Uint8Array,
  chain: Base58VanityChain
): { address: string; derivationPath: string } => {
  const btcType = btcAddrTypeForVanity(chain)
  if (btcType) {
    const fullPath = NON_EVM_SEED_PATHS[chain]
    const parentPath = fullPath.split('/').slice(0, 5).join('/')
    const child = getCachedParentHdKey(seed64, parentPath).deriveChild(0)
    if (!child.privateKey) throw new Error('Missing Bitcoin child private key')
    return { address: addressFromPrivateKeyBytes(child.privateKey, btcType).address, derivationPath: fullPath }
  }
  if (chain === 'solana') {
    const seed32 = deriveSlip0010Ed25519Seed(seed64, SOLANA_DEFAULT_PATH)
    return { address: solanaAccountFromSeedBytes(seed32, SOLANA_DEFAULT_PATH).address, derivationPath: SOLANA_DEFAULT_PATH }
  }
  if (chain === 'sui') {
    const key32 = deriveSlip0010Ed25519Key(seed64, SUI_DEFAULT_PATH)
    return { address: suiAccountFromPrivateKeyBytes(key32, SUI_DEFAULT_PATH).address, derivationPath: SUI_DEFAULT_PATH }
  }
  if (chain === 'aptos') {
    const key32 = deriveSlip0010Ed25519Key(seed64, APTOS_DEFAULT_PATH)
    return { address: aptosAccountFromPrivateKeyBytes(key32, APTOS_DEFAULT_PATH).address, derivationPath: APTOS_DEFAULT_PATH }
  }
  const child = getCachedParentHdKey(seed64, "m/44'/195'/0'/0").deriveChild(0)
  if (!child.privateKey) throw new Error('Missing Tron child private key')
  return { address: tronAccountFromPrivateKeyBytes(child.privateKey, TRON_DEFAULT_PATH).address, derivationPath: TRON_DEFAULT_PATH }
}

export const deriveNonEvmSeedBatch = async (
  phrases: readonly string[],
  chain: Base58VanityChain
): Promise<Array<{ mnemonic: string; address: string; derivationPath: string }>> => {
  const seeds = await deriveBip39SeedsBatch32(phrases)
  return seeds.map((seed64, idx) => {
    const derived = deriveNonEvmFromSeed64(seed64, chain)
    return { mnemonic: phrases[idx], address: derived.address, derivationPath: derived.derivationPath }
  })
}

export const verifyNonEvmSeedMatchByRederivation = (params: {
  mnemonic: string
  reportedAddress: string
  chain: Base58VanityChain
  mode: Base58PlacementMode
  effectivePattern: string
  caseSensitive: boolean
}): { address: string; secretFormatted: string; derivationPath: string; highlightRange: [number, number] } => {
  const cleanMnemonic = params.mnemonic.trim()
  const seed64 = mnemonicToSeedSync(cleanMnemonic, '')
  const derived = deriveNonEvmFromSeed64(seed64, params.chain)
  if (derived.address !== params.reportedAddress) {
    throw new Error('Non-EVM seed re-derivation address mismatch')
  }
  const range = matchBase58Address({
    address: derived.address,
    chain: params.chain,
    mode: params.mode,
    effectivePattern: params.effectivePattern,
    caseSensitive: params.caseSensitive,
  })
  if (!range) throw new Error('Re-derived non-EVM seed address does not satisfy pattern')
  return {
    address: derived.address,
    secretFormatted: cleanMnemonic,
    derivationPath: derived.derivationPath,
    highlightRange: range,
  }
}
