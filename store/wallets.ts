// store/wallets.ts — Zustand store for persistent wallet metadata, RPC config, and in-memory secrets

import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { DEFAULT_DERIVATION_PATH } from '@/lib/derive'
import { getDefaultRpcUrls } from '@/lib/rpc'
import type {
  ChainRpcMap,
  CreateWalletInput,
  SupportedChain,
  Wallet,
  WalletSecretPayload,
  WalletStoreState,
} from '@/types/wallet'

const WALLET_STORAGE_KEY = 'seedhunter.wallets.v1'

// Isolated in-memory vault map: never serialized to localStorage or exposed in list selectors
const inMemorySecretMap = new Map<string, WalletSecretPayload>()

const sanitizeWallet = (wallet: Wallet): Wallet => ({
  id: wallet.id,
  label: wallet.label,
  chain: wallet.chain,
  address: wallet.address,
  derivationPath: wallet.derivationPath || DEFAULT_DERIVATION_PATH,
  createdAt: wallet.createdAt,
  hasSecret: inMemorySecretMap.has(wallet.id),
})

const createWalletId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `wlt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

export const useWalletStore = create<WalletStoreState>()(
  persist(
    (set, get) => ({
      wallets: [],
      rpcUrls: getDefaultRpcUrls(),

      addWallet: (input: CreateWalletInput): Wallet => {
        const id: string = input.id?.trim() || createWalletId()
        const rawSecret: string = (
          input.seedPhrase ??
          input.secret ??
          input.privateKey ??
          ''
        ).trim()

        if (rawSecret.length > 0) {
          inMemorySecretMap.set(id, {
            id,
            secret: rawSecret,
            seedPhrase: input.seedPhrase?.trim() || rawSecret,
            privateKey: input.privateKey?.trim(),
          })
        }

        const newWallet: Wallet = {
          id,
          label: input.label.trim() || 'Untitled Wallet',
          chain: input.chain,
          address: input.address.trim(),
          derivationPath:
            input.derivationPath?.trim() || DEFAULT_DERIVATION_PATH,
          createdAt: new Date().toISOString(),
          hasSecret: inMemorySecretMap.has(id),
        }

        set((state) => ({
          wallets: [sanitizeWallet(newWallet), ...state.wallets],
        }))

        return sanitizeWallet(newWallet)
      },

      removeWallet: (id: string): void => {
        inMemorySecretMap.delete(id)
        set((state) => ({
          wallets: state.wallets.filter((wallet) => wallet.id !== id),
        }))
      },

      setSecret: (
        id: string,
        secretInput: Omit<WalletSecretPayload, 'id'>
      ): void => {
        const cleanSecret: string = (
          secretInput.seedPhrase ??
          secretInput.secret ??
          secretInput.privateKey ??
          ''
        ).trim()

        if (!cleanSecret) {
          return
        }

        inMemorySecretMap.set(id, {
          id,
          secret: cleanSecret,
          seedPhrase: secretInput.seedPhrase?.trim() || cleanSecret,
          privateKey: secretInput.privateKey?.trim(),
        })

        set((state) => ({
          wallets: state.wallets.map((wallet) =>
            wallet.id === id ? { ...wallet, hasSecret: true } : wallet
          ),
        }))
      },

      revealSecret: (id: string): WalletSecretPayload | null => {
        const entry: WalletSecretPayload | undefined =
          inMemorySecretMap.get(id)
        if (!entry) {
          return null
        }
        const existsInList: boolean = get().wallets.some(
          (wallet) => wallet.id === id
        )
        if (!existsInList) {
          inMemorySecretMap.delete(id)
          return null
        }
        return { ...entry }
      },

      clearSecrets: (): void => {
        inMemorySecretMap.clear()
        set((state) => ({
          wallets: state.wallets.map((wallet) => ({
            ...wallet,
            hasSecret: false,
          })),
        }))
      },

      setRpcUrl: (chain: SupportedChain, url: string): void => {
        set((state) => ({
          rpcUrls: {
            ...state.rpcUrls,
            [chain]: url.trim(),
          },
        }))
      },

      resetRpcUrls: (): void => {
        set({
          rpcUrls: getDefaultRpcUrls(),
        })
      },
    }),
    {
      name: WALLET_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        wallets: state.wallets.map((wallet) => ({
          id: wallet.id,
          label: wallet.label,
          chain: wallet.chain,
          address: wallet.address,
          derivationPath: wallet.derivationPath || DEFAULT_DERIVATION_PATH,
          createdAt: wallet.createdAt,
          hasSecret: false,
        })),
        rpcUrls: state.rpcUrls,
      }),
      merge: (persistedState, currentState) => {
        const typedPersisted = persistedState as
          | Partial<WalletStoreState>
          | undefined
        const restoredWallets: Wallet[] = Array.isArray(
          typedPersisted?.wallets
        )
          ? typedPersisted.wallets.map((wallet) => sanitizeWallet(wallet))
          : []
        const restoredRpcUrls: ChainRpcMap = {
          ...getDefaultRpcUrls(),
          ...(typedPersisted?.rpcUrls ?? {}),
        }
        return {
          ...currentState,
          wallets: restoredWallets,
          rpcUrls: restoredRpcUrls,
        }
      },
    }
  )
)

// Safe list selectors: return stable, already-sanitized state references
export const selectWallets = (state: WalletStoreState): Wallet[] =>
  state.wallets

export const selectRpcUrls = (state: WalletStoreState): ChainRpcMap =>
  state.rpcUrls

export const selectWalletById =
  (id: string) =>
  (state: WalletStoreState): Wallet | undefined =>
    state.wallets.find((wallet) => wallet.id === id)
