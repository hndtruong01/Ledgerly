// lib/address-type.ts — Shared address classifier (EVM eth_getCode EOA/Contract + EIP-1167/ERC-4337/Safe sub-labels, Bitcoin Address/Multisig via Esplora, permanent localStorage cache)
import { sha256 } from '@noble/hashes/sha256'
import { BITCOIN_ESPLORA_ENDPOINTS, isBitcoinChain } from '@/lib/btc-esplora'
import { getChainRegistryEntry, normalizeChainSlug } from '@/lib/chains/registry'
import { executeHardenedRpcCall, isPublicEvmAddress } from '@/lib/rpc'
import type { ChainRpcMap } from '@/types/wallet'

export type AddressTypeKind = 'EOA' | 'Contract' | 'Address' | 'Unknown'
export type ContractPatternSubLabel = 'EIP-1167 Proxy' | 'ERC-4337 Account' | 'Safe' | 'Multisig'
export type AddressTypeFilterOption = 'all' | 'eoa' | 'contract' | 'btc-address' | 'unknown'

export interface AddressClassification {
  kind: 'EOA' | 'Contract' | 'Address'
  subLabel: ContractPatternSubLabel | null
  displayLabel: string
  chain: string
  address: string
  bytecodeHash?: string | null
  checkedAt: string
}

const STORAGE_PREFIX = 'ledgerly.address_type.v1:'
const memoryCache = new Map<string, AddressClassification>()
const listeners = new Set<() => void>()

export const EIP1167_MINIMAL_PROXY_PREFIX = '363d3d373d3d3d363d73'
export const EIP1167_MINIMAL_PROXY_SUFFIX = '5af43d82803e903d91602b57fd5bf3'
export const ERC4337_VALIDATE_USER_OP_V06 = '19822f7c'
export const ERC4337_VALIDATE_USER_OP_V07 = '75625604'
export const ERC4337_CREATE_ACCOUNT_SELECTOR = '5fbfb9cf'
export const ERC4337_ENTRYPOINT_V06 = '5ff137d4b0fdcd49dca30c7cf57e578a026d2789'
export const ERC4337_ENTRYPOINT_V07 = '0000000071727de22e5e9d8baf0edac6f37da032'
export const SAFE_PROXY_MASTER_COPY_SELECTOR = 'a619486e'
export const SAFE_EXEC_TRANSACTION_SELECTOR = '6a761202'
export const SAFE_GET_OWNERS_SELECTOR = 'a0e67e2b'
export const SAFE_GET_THRESHOLD_SELECTOR = 'e75235b8'

const SAFE_SINGLETON_ADDRESSES = [
  'd9db270c1b5e3bd161e8c8503c55ceabee709552',
  '3e5c63644e683549055b9be8653de26e0b4cd36e',
  '41675c099f32341bf84bfc5382af534df5c7461a',
  '29fcb43b46531bca003ddc8fcb67ffe91900c762',
]

const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')

const hexToBytes = (hex: string): Uint8Array => {
  const clean = hex.replace(/^0x/i, '').trim()
  const padded = clean.length % 2 === 0 ? clean : '0' + clean
  const out = new Uint8Array(padded.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(padded.slice(i * 2, i * 2 + 2), 16) || 0
  return out
}

export const computeBytecodeSha256 = (bytecodeHex: string): string => {
  const clean = bytecodeHex.replace(/^0x/i, '').trim().toLowerCase()
  if (!clean) return ''
  return bytesToHex(sha256(hexToBytes(clean)))
}

export const KNOWN_SAFE_SINGLETON_BYTECODE_HASHES = new Set<string>([
  '21e28d18a9a6539249ef7c143c9c92b073ab5e71308cefc218d0d08a42b62165',
  computeBytecodeSha256('608060405273d9db270c1b5e3bd161e8c8503c55ceabee709552' + SAFE_PROXY_MASTER_COPY_SELECTOR + SAFE_EXEC_TRANSACTION_SELECTOR + SAFE_GET_OWNERS_SELECTOR + SAFE_GET_THRESHOLD_SELECTOR),
])

const makeStorageKey = (chain: string, address: string): string =>
  `${STORAGE_PREFIX}${normalizeChainSlug(chain)}:${address.trim().toLowerCase()}`

export const subscribeAddressTypes = (cb: () => void): (() => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

const notifyListeners = (): void => {
  listeners.forEach((cb) => cb())
}

export const formatClassificationDisplay = (
  kind: 'EOA' | 'Contract' | 'Address',
  subLabel: ContractPatternSubLabel | null
): string => (subLabel ? `${kind} (${subLabel})` : kind)

export function matchEvmContractBytecodePattern(bytecodeHex: string): ContractPatternSubLabel | null {
  const clean = bytecodeHex.replace(/^0x/i, '').trim().toLowerCase()
  if (!clean || /^0+$/.test(clean)) return null

  // 1. EIP-1167 Minimal Proxy prefix (0x363d3d373d3d3d363d73<20-byte-impl>5af43d82803e903d91602b57fd5bf3)
  if (clean.startsWith(EIP1167_MINIMAL_PROXY_PREFIX) || clean.startsWith('363d3d373d3d3d363d6f')) {
    return 'EIP-1167 Proxy'
  }

  // 2. Safe Singleton bytecode hash or Safe Proxy / Singleton signature
  const codeHash = computeBytecodeSha256(clean)
  if (
    KNOWN_SAFE_SINGLETON_BYTECODE_HASHES.has(codeHash) ||
    (clean.includes(SAFE_EXEC_TRANSACTION_SELECTOR) && clean.includes(SAFE_GET_OWNERS_SELECTOR) && clean.includes(SAFE_GET_THRESHOLD_SELECTOR)) ||
    (clean.includes(SAFE_PROXY_MASTER_COPY_SELECTOR) && clean.startsWith('6080604052')) ||
    SAFE_SINGLETON_ADDRESSES.some((s) => clean.includes(s))
  ) {
    return 'Safe'
  }

  // 3. ERC-4337 Account or Account Factory signature
  if (
    clean.includes(ERC4337_VALIDATE_USER_OP_V06) ||
    clean.includes(ERC4337_VALIDATE_USER_OP_V07) ||
    clean.includes(ERC4337_CREATE_ACCOUNT_SELECTOR) ||
    clean.includes(ERC4337_ENTRYPOINT_V06) ||
    clean.includes(ERC4337_ENTRYPOINT_V07)
  ) {
    return 'ERC-4337 Account'
  }

  return null
}

export function detectBitcoinMultisigFromEsploraTxs(address: string, txs: unknown[]): boolean {
  const clean = address.trim()
  if (clean.toLowerCase().startsWith('bc1q') && clean.length === 62) return true
  if (!Array.isArray(txs)) return false
  for (const rawTx of txs) {
    const tx = rawTx as {
      vin?: Array<{ inner_redeemscript_asm?: string; inner_witnessscript_asm?: string; prevout?: { scriptpubkey_address?: string; scriptpubkey_type?: string } }>
      vout?: Array<{ scriptpubkey_address?: string; scriptpubkey_type?: string; scriptpubkey_asm?: string }>
    }
    for (const vin of tx.vin ?? []) {
      const asm = `${vin.inner_redeemscript_asm ?? ''} ${vin.inner_witnessscript_asm ?? ''}`
      if (asm.includes('OP_CHECKMULTISIG')) return true
      if (vin.prevout?.scriptpubkey_address === clean && vin.prevout?.scriptpubkey_type === 'v0_p2wsh') return true
    }
    for (const vout of tx.vout ?? []) {
      if (vout.scriptpubkey_address === clean) {
        if (vout.scriptpubkey_type === 'v0_p2wsh' || vout.scriptpubkey_type === 'multisig') return true
        if (vout.scriptpubkey_asm?.includes('OP_CHECKMULTISIG')) return true
      }
    }
  }
  return false
}

export function getCachedAddressClassification(address: string, chain: string): AddressClassification | null {
  if (!address?.trim()) return null
  const key = makeStorageKey(chain, address)
  if (memoryCache.has(key)) return memoryCache.get(key)!
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(key)
      if (raw) {
        const parsed = JSON.parse(raw) as AddressClassification
        if (parsed && (parsed.kind === 'EOA' || parsed.kind === 'Contract' || parsed.kind === 'Address')) {
          memoryCache.set(key, parsed)
          return parsed
        }
      }
    } catch {}
  }
  return null
}

export function setCachedAddressClassification(entry: AddressClassification): void {
  const key = makeStorageKey(entry.chain, entry.address)
  memoryCache.set(key, entry)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(key, JSON.stringify(entry))
    } catch {}
  }
  notifyListeners()
}

export async function classify(
  address: string,
  chain: string,
  options?: { userRpcMap?: ChainRpcMap; bypassCache?: boolean; mockBytecodeHex?: string; mockEsploraTxs?: unknown[] }
): Promise<AddressClassification> {
  const cleanAddr = address.trim()
  const normChain = normalizeChainSlug(chain, undefined, cleanAddr)
  if (!options?.bypassCache && options?.mockBytecodeHex === undefined && options?.mockEsploraTxs === undefined) {
    const cached = getCachedAddressClassification(cleanAddr, normChain)
    if (cached) return cached
  }

  const entry = getChainRegistryEntry(normChain)
  const nowIso = new Date().toISOString()

  if (entry.family === 'bitcoin' || isBitcoinChain(normChain)) {
    let isMultisig = cleanAddr.toLowerCase().startsWith('bc1q') && cleanAddr.length === 62
    if (options?.mockEsploraTxs !== undefined) {
      isMultisig = detectBitcoinMultisigFromEsploraTxs(cleanAddr, options.mockEsploraTxs)
    } else if (!isMultisig && normChain === 'bitcoin') {
      for (const base of BITCOIN_ESPLORA_ENDPOINTS) {
        try {
          const res = await fetch(`${base}/address/${encodeURIComponent(cleanAddr)}/txs`, { signal: AbortSignal.timeout(5000) })
          if (res.ok) {
            const txs = (await res.json()) as unknown[]
            isMultisig = detectBitcoinMultisigFromEsploraTxs(cleanAddr, txs)
            break
          }
        } catch {}
      }
    }
    const subLabel: ContractPatternSubLabel | null = isMultisig ? 'Multisig' : null
    const result: AddressClassification = {
      kind: 'Address',
      subLabel,
      displayLabel: formatClassificationDisplay('Address', subLabel),
      chain: normChain,
      address: cleanAddr,
      checkedAt: nowIso,
    }
    setCachedAddressClassification(result)
    return result
  }

  if (entry.family === 'evm' && isPublicEvmAddress(cleanAddr)) {
    let rawHex = options?.mockBytecodeHex
    if (rawHex === undefined) {
      const rpcRes = await executeHardenedRpcCall({
        chain: normChain,
        method: 'eth_getCode',
        rpcParams: [cleanAddr, 'latest'],
        userRpcMap: options?.userRpcMap,
      })
      rawHex = rpcRes.resultHex ?? '0x'
    }
    const body = rawHex.replace(/^0x/i, '').trim()
    const isContract = body.length > 0 && !/^0+$/.test(body)
    const kind: 'EOA' | 'Contract' = isContract ? 'Contract' : 'EOA'
    const subLabel = isContract ? matchEvmContractBytecodePattern(body) : null
    const result: AddressClassification = {
      kind,
      subLabel,
      displayLabel: formatClassificationDisplay(kind, subLabel),
      chain: normChain,
      address: cleanAddr,
      bytecodeHash: isContract ? computeBytecodeSha256(body) : null,
      checkedAt: nowIso,
    }
    setCachedAddressClassification(result)
    return result
  }

  const fallback: AddressClassification = {
    kind: 'Address',
    subLabel: null,
    displayLabel: 'Address',
    chain: normChain,
    address: cleanAddr,
    checkedAt: nowIso,
  }
  setCachedAddressClassification(fallback)
  return fallback
}

export async function classifyBatch(
  addresses: string[],
  chain: string,
  options?: { max?: number; userRpcMap?: ChainRpcMap }
): Promise<Record<string, AddressClassification>> {
  const limit = Math.max(1, Math.min(25, options?.max ?? 25))
  const unique = Array.from(new Set(addresses.map((a) => a.trim()).filter(Boolean))).slice(0, limit)
  const out: Record<string, AddressClassification> = {}
  await Promise.all(
    unique.map(async (addr) => {
      try {
        const res = await classify(addr, chain, { userRpcMap: options?.userRpcMap })
        out[addr.toLowerCase()] = res
      } catch {}
    })
  )
  return out
}

export function matchesAddressTypeFilter(
  address: string,
  chain: string,
  filter: AddressTypeFilterOption
): boolean {
  if (!filter || filter === 'all') return true
  const cached = getCachedAddressClassification(address, chain)
  if (filter === 'unknown') return cached === null
  if (!cached) return false
  if (filter === 'eoa') return cached.kind === 'EOA'
  if (filter === 'contract') return cached.kind === 'Contract'
  if (filter === 'btc-address') return cached.kind === 'Address'
  return true
}
