// lib/ai-redactor.ts — Pre-flight security redaction rejecting keys/seeds and applying stable address aliases
import { isPublicEvmAddress } from './rpc'

export interface RedactionResult {
  allowed: boolean
  rejectedReason?: string
  redactedPayload?: any
  addressMap?: Record<string, string> // original -> alias
}

const HEX_64_REGEX = /(?:0x)?[0-9a-fA-F]{64}/
const WIF_REGEX = /\b[5KL][1-9A-HJ-NP-Za-km-z]{50,51}\b/
const BIP39_PHRASE_REGEX = /\b(?:[a-z]{3,8}\s+){11,23}[a-z]{3,8}\b/i
const FORBIDDEN_FIELD_NAMES = new Set([
  'privatekey',
  'privkey',
  'secret',
  'secretkey',
  'seedphrase',
  'seed_phrase',
  'mnemonic',
  'passphrase',
  'password',
  'encryptedsecret',
  'wif',
])

export const redactAiPayload = (
  rawPayload: unknown,
  anonymize: boolean = true
): RedactionResult => {
  const addressMap: Record<string, string> = {}
  let aliasCounter = 1

  const scanAndRedact = (val: any, fieldName = ''): any => {
    if (val === null || val === undefined) return val

    const cleanField = fieldName.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (FORBIDDEN_FIELD_NAMES.has(cleanField)) {
      throw new Error(`Payload contains forbidden sensitive field: "${fieldName}"`)
    }

    if (typeof val === 'string') {
      if (HEX_64_REGEX.test(val)) {
        throw new Error('Payload contains string matching 64-hex private key pattern')
      }
      if (WIF_REGEX.test(val)) {
        throw new Error('Payload contains string matching Bitcoin WIF private key pattern')
      }
      if (BIP39_PHRASE_REGEX.test(val.trim())) {
        throw new Error('Payload contains string matching BIP-39 mnemonic phrase pattern')
      }

      if (anonymize && isPublicEvmAddress(val)) {
        const lower = val.toLowerCase()
        if (!addressMap[lower]) {
          addressMap[lower] = `A${aliasCounter++}`
        }
        return addressMap[lower]
      }
      return val
    }

    if (Array.isArray(val)) {
      return val.map((item) => scanAndRedact(item, fieldName))
    }

    if (typeof val === 'object') {
      const result: Record<string, any> = {}
      for (const [k, v] of Object.entries(val)) {
        result[k] = scanAndRedact(v, k)
      }
      return result
    }

    return val
  }

  try {
    const redacted = scanAndRedact(rawPayload)
    return {
      allowed: true,
      redactedPayload: redacted,
      addressMap,
    }
  } catch (err: unknown) {
    return {
      allowed: false,
      rejectedReason: err instanceof Error ? err.message : 'Rejected by security redaction layer',
    }
  }
}
