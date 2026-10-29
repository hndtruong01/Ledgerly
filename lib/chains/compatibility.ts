// lib/chains/compatibility.ts — Per-chain derivation presets, key curves, address formats, and official wallet compatibility matrix
import { deriveBitcoinFromMnemonic } from '@/lib/btc'
import { deriveCosmosAccount, deriveXrpAccount } from '@/lib/chains/cosmos-xrp'
import { deriveEd25519Account } from '@/lib/chains/ed25519-family'
import { deriveSolanaFromMnemonic } from '@/lib/chains/solana'
import { deriveTonAccount, type TonMnemonicSchemeOption } from '@/lib/chains/ton'
import { deriveTronFromMnemonic } from '@/lib/chains/tron'
import { deriveUtxoWallet } from '@/lib/chains/utxo'
import { derive } from '@/lib/derive'

export interface ChainPathPreset { id: string; label: string; pathTemplate: string; isDefault?: boolean }
export interface WalletCompatItem { name: string; verified: boolean; notes?: string }
export interface ChainCompatibilitySpec {
  chainId: string; name: string; symbol: string; family: string; isEvm: boolean; defaultPath: string
  curve: 'secp256k1' | 'ed25519 (SLIP-0010)' | 'ed25519 (Native PBKDF2 / SLIP-0010)'
  addressFormat: string; presets: ChainPathPreset[]; wallets: WalletCompatItem[]
  multiPathWarning?: string; officialDocUrl: string; officialVectorIndex0: string
}

export const CHAIN_COMPATIBILITY_SPECS: ChainCompatibilitySpec[] = [
  {
    chainId: 'ethereum', name: 'Ethereum & EVM', symbol: 'ETH', family: 'evm', isEvm: true, defaultPath: "m/44'/60'/0'/0/{i}", curve: 'secp256k1',
    addressFormat: '0x + 40 hex (EIP-55 Checksum)', officialDocUrl: 'https://eips.ethereum.org/EIPS/eip-55',
    officialVectorIndex0: '0x9858EfFD232B4033E47d90003D41EC34EcaEda94',
    presets: [
      { id: 'bip44', label: 'Standard BIP-44 (MetaMask / Rabby / Trezor)', pathTemplate: "m/44'/60'/0'/0/{i}", isDefault: true },
      { id: 'ledger-live', label: 'Ledger Live Account', pathTemplate: "m/44'/60'/{i}'/0/0" },
      { id: 'ledger-legacy', label: 'Ledger Legacy (MEW)', pathTemplate: "m/44'/60'/0'/{i}" },
    ],
    wallets: [{ name: 'MetaMask', verified: true }, { name: 'Rabby', verified: true }, { name: 'Ledger Live', verified: true }, { name: 'Trezor Suite', verified: true }],
  },
  {
    chainId: 'bitcoin', name: 'Bitcoin', symbol: 'BTC', family: 'bitcoin', isEvm: false, defaultPath: "m/84'/0'/0'/0/{i}", curve: 'secp256k1',
    addressFormat: 'Bech32 (bc1q) / Taproot (bc1p) / Base58 (1, 3)', officialDocUrl: 'https://github.com/bitcoin/bips/blob/master/bip-0084.mediawiki',
    officialVectorIndex0: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu',
    multiPathWarning: 'Bitcoin uses different derivation prefixes per script type: BIP-84 (bc1q), BIP-86 (bc1p), BIP-49 (3...), and BIP-44 (1...).',
    presets: [
      { id: 'bip84', label: 'Native SegWit BIP-84 (bc1q)', pathTemplate: "m/84'/0'/0'/0/{i}", isDefault: true },
      { id: 'bip86', label: 'Taproot BIP-86 (bc1p)', pathTemplate: "m/86'/0'/0'/0/{i}" },
      { id: 'bip44', label: 'Legacy BIP-44 (1...)', pathTemplate: "m/44'/0'/0'/0/{i}" },
    ],
    wallets: [{ name: 'Sparrow Wallet', verified: true }, { name: 'Electrum', verified: true }, { name: 'Ledger Live', verified: true }, { name: 'BlueWallet', verified: false }],
  },
  {
    chainId: 'litecoin', name: 'Litecoin', symbol: 'LTC', family: 'bitcoin', isEvm: false, defaultPath: "m/84'/2'/0'/0/{i}", curve: 'secp256k1',
    addressFormat: 'Bech32 (ltc1q) / Base58 (L, M)', officialDocUrl: 'https://github.com/satoshilabs/slips/blob/master/slip-0044.md',
    officialVectorIndex0: 'ltc1qjmxnz78nmc8nq77wuxh25n2es7rzm5c2rkk4wh',
    presets: [
      { id: 'ltc-bip84', label: 'Native SegWit BIP-84 (ltc1q)', pathTemplate: "m/84'/2'/0'/0/{i}", isDefault: true },
      { id: 'ltc-bip44', label: 'Legacy BIP-44 (L...)', pathTemplate: "m/44'/2'/0'/0/{i}" },
    ],
    wallets: [{ name: 'Litewallet', verified: true }, { name: 'Ledger Live', verified: true }, { name: 'Trezor Suite', verified: true }, { name: 'Cake Wallet', verified: false }],
  },
  {
    chainId: 'dogecoin', name: 'Dogecoin', symbol: 'DOGE', family: 'bitcoin', isEvm: false, defaultPath: "m/44'/3'/0'/0/{i}", curve: 'secp256k1',
    addressFormat: 'Base58Check P2PKH (D...)', officialDocUrl: 'https://github.com/dogecoin/dogecoin',
    officialVectorIndex0: 'DBus3bamQjgJULBJtYXpEzDWQRwF5iwxgC',
    presets: [{ id: 'doge-bip44', label: 'Standard BIP-44 (D...)', pathTemplate: "m/44'/3'/0'/0/{i}", isDefault: true }],
    wallets: [{ name: 'Dogecoin Core', verified: true }, { name: 'Ledger Live', verified: true }, { name: 'Trust Wallet', verified: true }, { name: 'MyDoge', verified: false }],
  },
  {
    chainId: 'bitcoincash', name: 'Bitcoin Cash', symbol: 'BCH', family: 'bitcoin', isEvm: false, defaultPath: "m/44'/145'/0'/0/{i}", curve: 'secp256k1',
    addressFormat: 'CashAddr (bitcoincash:q...) / Legacy (1...)', officialDocUrl: 'https://documentation.cash/protocol/blockchain/encoding/cashaddr.html',
    officialVectorIndex0: 'bitcoincash:qqyx49mu0kkn9ftfj6hje6g2wfer34yfnq5tahq3q6',
    presets: [{ id: 'bch-bip44', label: 'Standard BIP-44 (Coin 145)', pathTemplate: "m/44'/145'/0'/0/{i}", isDefault: true }],
    wallets: [{ name: 'Electron Cash', verified: true }, { name: 'Ledger Live', verified: true }, { name: 'Bitcoin.com Wallet', verified: false }],
  },
  {
    chainId: 'solana', name: 'Solana', symbol: 'SOL', family: 'solana', isEvm: false, defaultPath: "m/44'/501'/{i}'/0'", curve: 'ed25519 (SLIP-0010)',
    addressFormat: 'Base58 (32-byte Ed25519 Public Key)', officialDocUrl: 'https://docs.solanalabs.com/cli/wallets/paper#hierarchical-derivation',
    officialVectorIndex0: 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk',
    multiPathWarning: "Solana wallets use multiple derivation paths: Phantom/Backpack default to m/44'/501'/0'/0', while Ledger/Solflare also support m/44'/501'/0'.",
    presets: [
      { id: 'sol-phantom', label: 'Phantom / Solflare Standard (4-level)', pathTemplate: "m/44'/501'/{i}'/0'", isDefault: true },
      { id: 'sol-trust', label: 'Trust Wallet / Ledger Root (3-level)', pathTemplate: "m/44'/501'/{i}'" },
    ],
    wallets: [{ name: 'Phantom', verified: true }, { name: 'Solflare', verified: true }, { name: 'Backpack', verified: true }, { name: 'Glow', verified: false }],
  },
  {
    chainId: 'tron', name: 'Tron', symbol: 'TRX', family: 'tron', isEvm: false, defaultPath: "m/44'/195'/0'/0/{i}", curve: 'secp256k1',
    addressFormat: 'Base58Check (0x41 prefix -> T...)', officialDocUrl: 'https://developers.tron.network/docs/account',
    officialVectorIndex0: 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH',
    presets: [{ id: 'tron-bip44', label: 'TronLink BIP-44 (Coin 195)', pathTemplate: "m/44'/195'/0'/0/{i}", isDefault: true }],
    wallets: [{ name: 'TronLink', verified: true }, { name: 'Ledger Live', verified: true }, { name: 'Trust Wallet', verified: true }, { name: 'Klever', verified: false }],
  },
  {
    chainId: 'near', name: 'NEAR Protocol', symbol: 'NEAR', family: 'ed25519', isEvm: false, defaultPath: "m/44'/397'/{i}'", curve: 'ed25519 (SLIP-0010)',
    addressFormat: '64-char lowercase hex (Implicit Account)', officialDocUrl: 'https://docs.near.org/concepts/protocol/account-id#implicit-accounts',
    officialVectorIndex0: '5510e2b44cae6eb807e3e0e45d579dda058c274abcba15e5cb84636f5d1ee412',
    presets: [{ id: 'near-slip10', label: 'NEAR Standard (Coin 397)', pathTemplate: "m/44'/397'/{i}'", isDefault: true }],
    wallets: [{ name: 'Meteor Wallet', verified: true }, { name: 'MyNearWallet', verified: true }, { name: 'HERE Wallet', verified: false }],
  },
  {
    chainId: 'aptos', name: 'Aptos', symbol: 'APT', family: 'ed25519', isEvm: false, defaultPath: "m/44'/637'/0'/0'/0'", curve: 'ed25519 (SLIP-0010)',
    addressFormat: '0x + 64 hex (SHA3-256 of pubKey || 0x00 scheme byte)', officialDocUrl: 'https://aptos.dev/en/network/blockchain/accounts',
    officialVectorIndex0: '0xeb663b681209e7087d681c5d3eed12aaa8e1915e7c87794542c3f96e94b3d3bf',
    presets: [{ id: 'aptos-aip', label: "Petra / Aptos SLIP-0010 (m/44'/637'/0'/0'/0')", pathTemplate: "m/44'/637'/0'/0'/0'", isDefault: true }],
    wallets: [{ name: 'Petra Wallet', verified: true }, { name: 'Pontem Wallet', verified: true }, { name: 'Martian Wallet', verified: false }],
  },
  {
    chainId: 'sui', name: 'Sui', symbol: 'SUI', family: 'ed25519', isEvm: false, defaultPath: "m/44'/784'/{i}'/0'/0'", curve: 'ed25519 (SLIP-0010)',
    addressFormat: '0x + 64 hex (BLAKE2b-256 of 0x00 || pubkey)', officialDocUrl: 'https://docs.sui.io/concepts/cryptography/transaction-auth/keys-addresses',
    officialVectorIndex0: '0x5e93a736d04fbb25737aa40bee40171ef79f65fae833749e3c089fe7cc2161f1',
    presets: [{ id: 'sui-standard', label: 'Sui Wallet SLIP-0010 (Coin 784)', pathTemplate: "m/44'/784'/{i}'/0'/0'", isDefault: true }],
    wallets: [{ name: 'Sui Wallet', verified: true }, { name: 'Suiet', verified: true }, { name: 'Ethos Wallet', verified: false }],
  },
  {
    chainId: 'ton', name: 'The Open Network', symbol: 'TON', family: 'ed25519', isEvm: false, defaultPath: "m/44'/607'/0'", curve: 'ed25519 (Native PBKDF2 / SLIP-0010)',
    addressFormat: 'Wallet v4r2 Workchain 0 · Bounceable (EQ...) & Non-Bounceable (UQ...)', officialDocUrl: 'https://docs.ton.org/standard/wallets/mnemonics',
    officialVectorIndex0: 'EQD2NmD_lH5f5u1Kj3KfGyTvhZSX0Eg6qp2a5IQUKXxOG21n',
    multiPathWarning: 'TON has TWO incompatible mnemonic schemes: (1) Native TON (PBKDF2-SHA512 with salt "TON default seed", used by Tonkeeper/MyTonWallet) and (2) BIP-39 SLIP-0010 at m/44\'/607\'/0\' (used by Telegram Wallet / Trust Wallet). Importing into the wrong wallet type yields a completely different address!',
    presets: [
      { id: 'ton-bip39', label: "BIP-39 / Telegram Wallet (SLIP-0010 m/44'/607'/0')", pathTemplate: "m/44'/607'/0'", isDefault: true },
      { id: 'ton-native', label: 'TON Native Scheme (Tonkeeper PBKDF2-SHA512 · "TON default seed")', pathTemplate: 'ton-native/pbkdf2-sha512/v4r2' },
    ],
    wallets: [{ name: 'Tonkeeper (Native TON)', verified: true }, { name: 'Telegram Wallet (BIP-39)', verified: true }, { name: 'MyTonWallet', verified: true }, { name: 'Tonhub', verified: false }],
  },
  {
    chainId: 'stellar', name: 'Stellar', symbol: 'XLM', family: 'ed25519', isEvm: false, defaultPath: "m/44'/148'/{i}'", curve: 'ed25519 (SLIP-0010)',
    addressFormat: 'StrKey Base32 (G... Public / S... Secret)', officialDocUrl: 'https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0005.md',
    officialVectorIndex0: 'GB3JDWCQJCWMJ3IILWIGDTQJJC5567PGVEVXSCVPEQOTDN64VJBDQBYX',
    presets: [{ id: 'stellar-sep5', label: 'SEP-0005 Standard (Coin 148)', pathTemplate: "m/44'/148'/{i}'", isDefault: true }],
    wallets: [{ name: 'Freighter', verified: true }, { name: 'Lobstr', verified: true }, { name: 'Solar Wallet', verified: false }],
  },
  {
    chainId: 'cosmos', name: 'Cosmos Hub', symbol: 'ATOM', family: 'cosmos', isEvm: false, defaultPath: "m/44'/118'/0'/0/{i}", curve: 'secp256k1',
    addressFormat: 'Bech32 (cosmos1...)', officialDocUrl: 'https://docs.cosmos.network/main/learn/beginner/accounts',
    officialVectorIndex0: 'cosmos19rl4cm2hmr8afy4kldpxz3fka4jguq0auqdal4',
    presets: [{ id: 'cosmos-bip44', label: 'Keplr / Cosmos Standard (Coin 118)', pathTemplate: "m/44'/118'/0'/0/{i}", isDefault: true }],
    wallets: [{ name: 'Keplr', verified: true }, { name: 'Leap Wallet', verified: true }, { name: 'Cosmostation', verified: true }],
  },
  {
    chainId: 'xrp', name: 'XRP Ledger', symbol: 'XRP', family: 'xrp', isEvm: false, defaultPath: "m/44'/144'/0'/0/{i}", curve: 'secp256k1',
    addressFormat: 'Ripple Base58Check (r...)', officialDocUrl: 'https://xrpl.org/docs/concepts/accounts/addresses',
    officialVectorIndex0: 'rHsMGQEkVNJmpGWs8XUBoTBiAAbwxZN5v3',
    multiPathWarning: "XRP Ledger wallets may use secp256k1 BIP-44 (m/44'/144'/0'/0/0 in Ledger/Xaman) or Ed25519 key pairs.",
    presets: [
      { id: 'xrp-bip44', label: 'Ledger / Xaman Standard BIP-44 (Coin 144)', pathTemplate: "m/44'/144'/0'/0/{i}", isDefault: true },
      { id: 'xrp-account', label: 'Account-indexed BIP-44', pathTemplate: "m/44'/144'/{i}'/0/0" },
    ],
    wallets: [{ name: 'Xaman (Xumm)', verified: true }, { name: 'Ledger Live', verified: true }, { name: 'Crossmark', verified: false }],
  },
]

export const getChainCompatibility = (chainId: string): ChainCompatibilitySpec => {
  const clean = (chainId || 'ethereum').trim().toLowerCase()
  return CHAIN_COMPATIBILITY_SPECS.find((c) => c.chainId === clean) ?? CHAIN_COMPATIBILITY_SPECS[0]
}

export function deriveFirstAddressForCompat(
  chainId: string,
  mnemonic: string,
  presetOrPath?: string,
  tonSchemeOverride?: TonMnemonicSchemeOption
): {
  address: string
  path: string
  bounceableAddress?: string
  nonBounceableAddress?: string
  rawAddress?: string
  privateKeyExport?: string
  schemeLabel?: string
} {
  const spec = getChainCompatibility(chainId)
  const preset = spec.presets.find((p) => p.id === presetOrPath || p.pathTemplate === presetOrPath) ?? spec.presets.find((p) => p.isDefault) ?? spec.presets[0]
  const path = (presetOrPath && presetOrPath.startsWith('m/') ? presetOrPath : preset.pathTemplate).replace('{i}', '0').replace('{index}', '0')

  if (chainId === 'ethereum') return { address: derive(mnemonic, path), path }
  if (chainId === 'bitcoin') {
    const addrType = preset.id === 'bip86' ? 'p2tr' : preset.id === 'bip44' ? 'p2pkh' : 'p2wpkh'
    const b = deriveBitcoinFromMnemonic(mnemonic, { addressType: addrType, pathTemplate: preset.pathTemplate.replace('{i}', '{index}'), index: 0 })
    return { address: b.address, path: b.derivationPath, privateKeyExport: b.wif }
  }
  if (chainId === 'litecoin') {
    const u = deriveUtxoWallet('litecoin', mnemonic, 0, preset.id !== 'ltc-bip44')
    return { address: u.address, path: u.path, privateKeyExport: u.wif }
  }
  if (chainId === 'dogecoin' || chainId === 'bitcoincash') {
    const u = deriveUtxoWallet(chainId, mnemonic, 0, true)
    return { address: u.address, path: u.path, privateKeyExport: u.wif }
  }
  if (chainId === 'solana') {
    const s = deriveSolanaFromMnemonic(mnemonic, { path })
    return { address: s.address, path: s.derivationPath, privateKeyExport: s.secretKeyBase58 }
  }
  if (chainId === 'tron') {
    const t = deriveTronFromMnemonic(mnemonic, { path })
    return { address: t.address, path: t.derivationPath, privateKeyExport: t.privateKeyHex }
  }
  if (chainId === 'ton') {
    const scheme: TonMnemonicSchemeOption =
      tonSchemeOverride && tonSchemeOverride !== 'auto'
        ? tonSchemeOverride
        : presetOrPath?.includes('ton-native')
          ? 'ton-native'
          : presetOrPath?.startsWith("m/44'/607'")
            ? 'ton-bip39'
            : 'auto'
    const ton = deriveTonAccount(mnemonic, { scheme, path })
    return {
      address: ton.bounceableAddress,
      bounceableAddress: ton.bounceableAddress,
      nonBounceableAddress: ton.nonBounceableAddress,
      rawAddress: ton.rawAddress,
      privateKeyExport: ton.privateKeyExport,
      path: ton.path,
      schemeLabel: ton.schemeLabel,
    }
  }
  if (chainId === 'near' || chainId === 'aptos' || chainId === 'sui' || chainId === 'stellar') {
    const e = deriveEd25519Account(chainId, mnemonic, undefined, { customPath: path })
    return { address: e.address, path: e.path, privateKeyExport: e.privateKeyExport }
  }
  if (chainId === 'cosmos') return deriveCosmosAccount(mnemonic, 0)
  if (chainId === 'xrp') return deriveXrpAccount(mnemonic, 0)
  return { address: derive(mnemonic, path), path }
}
