// lib/guards/blocklist.ts — Tier 2 public blocklist of known test seeds, dev keys, and low-scalar keys
export const PUBLIC_BLOCKED_MNEMONICS = new Set<string>([
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art',
  'zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo wrong',
  'legal winner thank year wave sausage worth useful legal winner thank yellow',
  'letter advice cage absurd amount doctor acoustic avoid letter advice cage above',
  'test test test test test test test test test test test junk',
])

export const HARDHAT_ANVIL_DEFAULT_KEYS = new Set<string>([
  '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
  '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
  '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a',
  '0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6',
  '0x47e179ec340048711f30ab4565d1b614e588d50db45c0c92d54fb34262312188',
  '0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba',
  '0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e',
  '0x4bb5544b07c528dd4c55da4f7308a309329d3301633d59e03db5e7ee3d312e60',
  '0xdbda1821b80551c9d65939329250298aa3472ba22feea921c0cf5d620ea67b97',
  '0x2a871d0798f97d79848a013d4936a73bf4cc922c825d33c1cf7073dff6d409c6',
  '0x4f3edf983ac636a65a842ce7c78d9aa706d3b113bce9c46f30d7d21715b23b1d',
  '0x6cbed15c793ce57650b9877cf21a6d0d61e1c295396d429ec5c20e86f1174626',
])

const COMMON_WORDLIST_SHA256 = new Set<string>([
  '0x5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8', // password
  '0x8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92', // 123456
  '0xc775e7b757ede630cd0aa1113bd102661ab38829ca52a6422ab782862f268646', // 12345678
  '0xef92b778bafe771e89245b89ecbc08a44a4e166c06659911881f383d4473e94f', // secret
  '0xd033e22ae348aeb5660fc2140aec35850c4da997369cf4c010c2f2d4be5766b2', // admin
  '0x8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918', // admin123
  '0x6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b', // 1
  '0xdffd6021bb2bd5b0af676290809ec3a53191dd81c7f70a4b28688a362182986f', // hello
])

const TWO_POW_64 = BigInt('0x10000000000000000')

export const isPublicBlockedMnemonic = (phrase: string): boolean => {
  const norm = phrase.trim().toLowerCase().replace(/\s+/g, ' ')
  return PUBLIC_BLOCKED_MNEMONICS.has(norm)
}

export const isPublicBlockedKey = (rawKeyHex: string): { blocked: boolean; reason?: string } => {
  const clean = rawKeyHex.trim().toLowerCase().replace(/^0x/, '')
  if (!clean || clean.length !== 64 || !/^[0-9a-f]{64}$/.test(clean)) {
    return { blocked: false }
  }

  const prefixed = `0x${clean}`
  if (HARDHAT_ANVIL_DEFAULT_KEYS.has(prefixed)) {
    return { blocked: true, reason: 'Matches public dev private key (Hardhat/Anvil/Ganache)' }
  }

  try {
    const val = BigInt(prefixed)
    if (val > BigInt(0) && val <= TWO_POW_64) {
      return { blocked: true, reason: 'Matches weak scalar in range 1 to 2^64' }
    }
  } catch {}

  if (COMMON_WORDLIST_SHA256.has(prefixed)) {
    return { blocked: true, reason: 'Matches SHA-256 hash of a common word or dictionary password' }
  }

  return { blocked: false }
}
