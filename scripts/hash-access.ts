// scripts/hash-access.ts — Computes APP_ACCESS_HASH from master password using PBKDF2-SHA256 for Ledgerly

import { pbkdf2Sync } from 'crypto'
import * as readline from 'readline'

const readPassword = (): Promise<string> => {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      let data = ''
      process.stdin.on('data', (chunk) => {
        data += chunk.toString('utf8')
      })
      process.stdin.on('end', () => {
        resolve(data.replace(/[\r\n]+$/, ''))
      })
      return
    }

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    })

    const stdin = process.stdin
    const isRaw = stdin.isRaw
    if (typeof stdin.setRawMode === 'function') {
      stdin.setRawMode(true)
    }

    process.stdout.write('Enter Master Password: ')
    let password = ''

    const onData = (charBuf: Buffer): void => {
      const char = charBuf.toString('utf8')
      if (char === '\n' || char === '\r' || char === '\u0004') {
        if (typeof stdin.setRawMode === 'function') {
          stdin.setRawMode(isRaw)
        }
        stdin.removeListener('data', onData)
        process.stdout.write('\n')
        rl.close()
        resolve(password)
      } else if (char === '\u0003') {
        process.exit(1)
      } else if (char === '\b' || char === '\x7f') {
        if (password.length > 0) {
          password = password.slice(0, -1)
        }
      } else {
        password += char
      }
    }

    stdin.on('data', onData)
  })
}

async function main(): Promise<void> {
  const password = await readPassword()
  const derived = pbkdf2Sync(
    password,
    'ledgerly-access-v1',
    150000,
    32,
    'sha256'
  )
  console.log(derived.toString('hex'))
}

void main()
