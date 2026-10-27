// lib/known-labels.ts — Local Known Labels map (Zero, Burn, Precompiles, Safe, ERC-4337, and Address Book)
export interface KnownLabelInfo {
  label: string
  category: 'system' | 'precompile' | 'contract-wallet' | 'address-book'
  isContract?: boolean
}

const STATIC_KNOWN_LABELS: Record<string, KnownLabelInfo> = {
  '0x0000000000000000000000000000000000000000': { label: 'Zero Address', category: 'system', isContract: false },
  '0x000000000000000000000000000000000000dead': { label: 'Burn Address', category: 'system', isContract: false },
  '0x0000000000000000000000000000000000000001': { label: 'ecrecover', category: 'precompile', isContract: true },
  '0x0000000000000000000000000000000000000002': { label: 'SHA-256', category: 'precompile', isContract: true },
  '0x0000000000000000000000000000000000000003': { label: 'RIPEMD-160', category: 'precompile', isContract: true },
  '0x0000000000000000000000000000000000000004': { label: 'identity', category: 'precompile', isContract: true },
  '0x0000000000000000000000000000000000000005': { label: 'modexp', category: 'precompile', isContract: true },
  '0x0000000000000000000000000000000000000006': { label: 'bn256Add', category: 'precompile', isContract: true },
  '0x0000000000000000000000000000000000000007': { label: 'bn256ScalarMul', category: 'precompile', isContract: true },
  '0x0000000000000000000000000000000000000008': { label: 'bn256Pairing', category: 'precompile', isContract: true },
  '0x0000000000000000000000000000000000000009': { label: 'blake2f', category: 'precompile', isContract: true },
  // Common Contract Wallet EntryPoints & Singleton Factories
  '0x5ff137d4b0fdcd49dca30c7cf57e578a026d2789': { label: 'ERC-4337 EntryPoint v0.6', category: 'contract-wallet', isContract: true },
  '0x0000000071727de22e5e9d8baf0edac6f37da032': { label: 'ERC-4337 EntryPoint v0.7', category: 'contract-wallet', isContract: true },
  '0xd9db270c1b5e3bd161e8c8503c55ceabee709552': { label: 'Safe L2 Singleton', category: 'contract-wallet', isContract: true },
  '0x41f3e7923dd029e00a30bc5669997120932e6659': { label: 'Safe Proxy Factory', category: 'contract-wallet', isContract: true },
}

export const getKnownAddressLabel = (
  address: string,
  userAddressBookMap?: Record<string, string>
): KnownLabelInfo | null => {
  if (!address) return null
  const lower = address.trim().toLowerCase()
  if (userAddressBookMap && userAddressBookMap[lower]) {
    return {
      label: userAddressBookMap[lower],
      category: 'address-book',
    }
  }
  return STATIC_KNOWN_LABELS[lower] ?? null
}

export const detectContractWalletPattern = (
  contractNameOrBytecode?: string | null
): string | null => {
  if (!contractNameOrBytecode) return null
  const lower = contractNameOrBytecode.toLowerCase()
  if (lower.includes('gnosis') || lower.includes('safe') || lower.includes('gnosissafe')) {
    return 'Safe'
  }
  if (lower.includes('entrypoint') || lower.includes('simpleaccount') || lower.includes('erc4337') || lower.includes('biconomy') || lower.includes('kernel')) {
    return 'ERC-4337'
  }
  return null
}
