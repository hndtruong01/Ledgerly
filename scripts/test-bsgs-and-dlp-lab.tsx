// scripts/test-bsgs-and-dlp-lab.tsx — Offline unit + DOM test suite for deterministic BSGS solver, auto-routing, and toy-curve DLP Algorithm Lab
import assert from 'node:assert/strict'
import React, { act } from 'react'
import { secp256k1 } from '@noble/curves/secp256k1'
import { privateKeyToAddress } from 'viem/accounts'
import { setupHappyDomEnv, triggerReactInputChange } from './test-dom-env'

const waitForBsgs = (fn: () => Promise<void>): Promise<void> => fn()

const run = async (): Promise<void> => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
  const dom = setupHappyDomEnv({ width: 390, height: 844 })
  const [
    { createRoot },
    pkr,
    dlp,
    toy,
    { DlpAlgorithmLab },
    { PartialKeyRecoveryPanel },
  ] = await Promise.all([
    import('react-dom/client'),
    import('../lib/partial-key-recovery'),
    import('../lib/dlp-lab/algorithms'),
    import('../lib/dlp-lab/toy-curve'),
    import('../components/vault/dlp-algorithm-lab'),
    import('../components/vault/partial-key-recovery-panel'),
  ])

  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)

  try {
    // Case 1: Deterministic engine selector enforces 32-bit BSGS cap
    const parsed16 = pkr.parseKeyTemplate(`${'a'.repeat(60)}____`, 'nibble')
    const parsed32 = pkr.parseKeyTemplate(`${'a'.repeat(56)}________`, 'nibble')
    const parsed36 = pkr.parseKeyTemplate(`${'a'.repeat(55)}_________`, 'nibble')
    const parsedScattered = pkr.parseKeyTemplate(`_${'a'.repeat(62)}_`, 'nibble')
    const dummyPub = '04' + '1'.repeat(128)

    assert.equal(pkr.selectRecoveryEngine(pkr.findContiguousBlankRange(parsedScattered), dummyPub).mode, 'linear')
    assert.equal(pkr.selectRecoveryEngine(pkr.findContiguousBlankRange(parsed16), '').mode, 'linear')
    const sel16 = pkr.selectRecoveryEngine(pkr.findContiguousBlankRange(parsed16), dummyPub)
    assert.equal(sel16.mode, 'bsgs')
    assert.equal(sel16.babySteps, 256)
    const sel32 = pkr.selectRecoveryEngine(pkr.findContiguousBlankRange(parsed32), dummyPub)
    assert.equal(sel32.mode, 'bsgs')
    assert.equal(sel32.babySteps, 65536)
    const sel36 = pkr.selectRecoveryEngine(pkr.findContiguousBlankRange(parsed36), dummyPub)
    assert.equal(sel36.mode, 'kangaroo')
    console.log('PASS case 1: engine auto-routing selects Linear (scattered/no pubkey), BSGS (<=32-bit), and Kangaroo (>32-bit)')

    // Case 2: Deterministic secp256k1 BSGS recovers trailing, mid-template, and x=0 keys
    const runBsgs = (template: string, secretHex: string, gran: 'nibble' | 'byte'): Promise<{ key: string; addr: string; steps: number }> =>
      new Promise((resolve, reject) => {
        const parsed = pkr.parseKeyTemplate(template, gran)
        const range = pkr.findContiguousBlankRange(parsed)
        const pub = Buffer.from(secp256k1.getPublicKey(secretHex, false)).toString('hex')
        let matchKey = '', matchAddr = '', totalSteps = 0
        pkr.startBsgsSearch({
          targetPublicKey: pub,
          range,
          onMatch: (sol, steps) => { matchKey = sol.privateKeyHex; matchAddr = sol.derivedAddress; totalSteps = steps },
          onFinished: (found, steps) => {
            if (!found) return reject(new Error('BSGS failed to recover planted key'))
            resolve({ key: matchKey, addr: matchAddr, steps: totalSteps || steps })
          },
          onError: (msg) => reject(new Error(msg)),
        })
      })

    await waitForBsgs(async () => {
      const k1 = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab57c2'
      const r1 = await runBsgs('0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab____', k1, 'nibble')
      assert.equal(r1.key, k1)
      assert.equal(r1.addr, privateKeyToAddress(`0x${k1}`).toLowerCase())
      assert.ok(r1.steps <= 512, `Expected <=512 ops for 16-bit BSGS, got ${r1.steps}`)

      const kMid = '0123456789abcdef0123456789abcdef0123456789abcdefbeef000011223344'
      const rMid = await runBsgs('0123456789abcdef0123456789abcdef0123456789abcdef____000011223344', kMid, 'byte')
      assert.equal(rMid.key, kMid)
      assert.equal(rMid.addr, privateKeyToAddress(`0x${kMid}`).toLowerCase())

      const kZero = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab0000'
      const rZero = await runBsgs('0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab____', kZero, 'nibble')
      assert.equal(rZero.key, kZero)
    })
    console.log('PASS case 2: deterministic BSGS recovers trailing, mid-template byte-aligned, and x=0 keys in <=512 ops')

    // Case 3: Toy-curve DLP race on smooth-240 and prime-271
    const smooth = toy.getToyCurvePreset('smooth-240')
    for (const kVal of [BigInt(19), BigInt(173), BigInt(229)]) {
      const race = dlp.runDlpToyRace(smooth, kVal)
      const linear = race.results.find((r) => r.id === 'linear')
      const bsgs = race.results.find((r) => r.id === 'bsgs')
      const ph = race.results.find((r) => r.id === 'pohlig-hellman')
      assert.ok(linear?.verified && linear.recoveredK === kVal)
      assert.ok(bsgs?.verified && bsgs.recoveredK === kVal)
      assert.ok(ph?.verified && ph.recoveredK === kVal)
      assert.equal(race.pohligSteps.length, 3)
      assert.ok(race.crtFormula?.includes(`k = ${kVal.toString()}`))
    }
    const prime = toy.getToyCurvePreset('prime-271')
    const pRace = dlp.runDlpToyRace(prime, BigInt(137))
    assert.equal(pRace.results.find((r) => r.id === 'linear')?.recoveredK, BigInt(137))
    assert.equal(pRace.results.find((r) => r.id === 'bsgs')?.recoveredK, BigInt(137))
    assert.equal(pRace.results.find((r) => r.id === 'pohlig-hellman')?.status, 'not-applicable')
    console.log('PASS case 3: toy-curve race recovers exact secrets across Linear/BSGS/Pohlig-Hellman on smooth-240 and disables PH on prime-271')

    // Case 4: secp256k1 complexity calculator verdicts
    const c32 = dlp.computeSecp256k1Complexity(32)
    assert.ok(c32.find((r) => r.algorithm === 'Baby-Step Giant-Step')?.statusLabel.includes('Auto-selected'))
    const c40 = dlp.computeSecp256k1Complexity(40)
    assert.ok(c40.find((r) => r.algorithm === "Pollard's Kangaroo")?.statusLabel.includes('Auto-selected'))
    assert.ok(c40.find((r) => r.algorithm === 'Pohlig-Hellman')?.statusLabel.includes('Blocked'))
    console.log('PASS case 4: secp256k1 complexity calculator reflects 32-bit BSGS cap, Kangaroo handoff, and prime-order PH immunity')

    // Case 5: DOM test for DLP Algorithm Lab & PartialKeyRecoveryPanel sub-view toggle
    await act(async () => { root.render(<DlpAlgorithmLab />) })
    assert.ok(host.textContent?.includes('Live 5-Way Collision Race'))
    assert.ok(host.textContent?.includes('Pohlig-Hellman Subgroup Decomposition'))
    const primeRadio = Array.from(host.querySelectorAll('button[role="radio"]')).find((b) => b.textContent?.includes('Prime-Order Toy Curve'))
    assert.ok(primeRadio instanceof HTMLButtonElement)
    await act(async () => { primeRadio.click() })
    assert.ok(host.textContent?.includes('Not applicable'))
    const kInput = host.querySelector('#dlp-secret-k')
    assert.ok(kInput instanceof HTMLInputElement && kInput.className.includes('text-base') && kInput.className.includes('min-h-[44px]'))
    await act(async () => { triggerReactInputChange(kInput, '9999') })
    const runBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Run All Algorithms'))
    assert.ok(runBtn instanceof HTMLButtonElement)
    await act(async () => { runBtn.click() })
    assert.ok(host.textContent?.includes('Secret scalar k must be between 1 and 270'))

    await act(async () => { root.render(<PartialKeyRecoveryPanel defaultWorkerCount={2} />) })
    const labTab = Array.from(host.querySelectorAll('button[role="tab"]')).find((b) => b.textContent?.includes('DLP Algorithm Lab'))
    assert.ok(labTab instanceof HTMLButtonElement)
    await act(async () => { labTab.click() })
    assert.ok(host.textContent?.includes('secp256k1 Security Reality & Range Calculator'))
    console.log('PASS case 5: DLP Algorithm Lab DOM flows and PartialKeyRecoveryPanel sub-view switcher verified')
  } finally {
    await act(async () => { root.unmount() })
    host.remove()
    dom.cleanup()
  }
}

void run()
