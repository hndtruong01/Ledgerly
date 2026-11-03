// lib/wallet-analytics-normalize.ts — Address normalization and Shannon entropy computation
export const normalizeAddressParts = (
  address: string,
  chainFamily?: string
): { prefix: string; rawBody: string; normalizedBody: string; isEvmHex: boolean } => {
  const trimmed = address.trim()
  if (/^0x[0-9a-fA-F]{40}$/.test(trimmed)) {
    const rawBody = trimmed.slice(2)
    return { prefix: '0x', rawBody, normalizedBody: rawBody.toLowerCase(), isEvmHex: true }
  }
  if (/^0x[0-9a-fA-F]+$/.test(trimmed)) {
    const rawBody = trimmed.slice(2)
    return {
      prefix: '0x',
      rawBody,
      normalizedBody: rawBody.toLowerCase(),
      isEvmHex: chainFamily === 'evm' && rawBody.length === 40,
    }
  }
  return { prefix: '', rawBody: trimmed, normalizedBody: trimmed.toLowerCase(), isEvmHex: false }
}

export const computeShannonEntropy = (body: string): number => {
  const len = body.length
  if (len === 0) return 0
  const counts = new Map<string, number>()
  for (let i = 0; i < len; i += 1) {
    const ch = body[i]
    counts.set(ch, (counts.get(ch) ?? 0) + 1)
  }
  let entropy = 0
  for (const count of counts.values()) {
    const p = count / len
    entropy -= p * Math.log2(p)
  }
  return Math.round(entropy * 1000) / 1000
}
