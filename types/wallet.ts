// types/wallet.ts — Domain types for wallet metadata, isolated secrets, and RPC balances

export type SupportedChain =
  | 'ethereum'
  | 'arbitrum'
  | 'optimism'
  | 'base'
  | 'polygon'

export type MnemonicWordCount = 12 | 24

export type ChainRpcMap = Record<SupportedChain, string>

export interface ChainMetadata {
  id: SupportedChain
  name: string
  symbol: string
  defaultRpcUrl: string
}

export interface Wallet {
  id: string
  label: string
  chain: SupportedChain
  address: string
  derivationPath: string
  createdAt: string
  hasSecret: boolean
}

export interface WalletSecretPayload {
  id: string
  secret: string
  seedPhrase?: string
  privateKey?: string
}

export interface CreateWalletInput {
  id?: string
  label: string
  chain: SupportedChain
  address: string
  derivationPath?: string
  secret?: string
  seedPhrase?: string
  privateKey?: string
}

export interface DerivedWalletPreview {
  address: string
  derivationPath: string
  isValid: boolean
  error: string | null
}

export type BalanceStatus = 'idle' | 'loading' | 'success' | 'error'

export interface WalletBalanceEntry {
  walletId: string
  address: string
  chain: SupportedChain
  symbol: string
  rawWei: string | null
  formatted: string | null
  status: BalanceStatus
  error: string | null
  updatedAt: string | null
}

export interface FetchBalanceResult {
  rawWei: string
  formatted: string
  symbol: string
  rpcUrl: string
  fetchedAt: string
}

export interface WalletStoreState {
  wallets: Wallet[]
  rpcUrls: ChainRpcMap
  addWallet: (input: CreateWalletInput) => Wallet
  removeWallet: (id: string) => void
  setSecret: (id: string, secret: Omit<WalletSecretPayload, 'id'>) => void
  revealSecret: (id: string) => WalletSecretPayload | null
  clearSecrets: () => void
  setRpcUrl: (chain: SupportedChain, url: string) => void
  resetRpcUrls: () => void
}
