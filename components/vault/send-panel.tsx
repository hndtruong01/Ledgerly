// components/vault/send-panel.tsx — EVM Send flow with Address Book/ENS recipient, lookalike check, per-tx limit, password re-entry, and 10s cancel countdown
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink, Lock, RefreshCw, Send, ShieldAlert, X } from 'lucide-react'
import { LookalikeBadge } from '@/components/vault/lookalike-badge'
import { fetchAddressBookClient, getCachedAddressBook, subscribeAddressBook, type AddressBookEntry } from '@/lib/address-book'
import { getChainRegistryEntry, getEvmRegistryChains } from '@/lib/chains/registry'
import { isLikelyEnsName, lookupEnsNameForAddress, resolveEnsNameToAddress } from '@/lib/ens'
import {
  checkEvmTransactionReceiptStatus, estimateEvmSendGas, getPerTransactionLimit,
  setPerTransactionLimit, signAndBroadcastEvmTransfer, verifyLoginPasswordClient,
  type EvmBroadcastResult, type EvmSendEstimate,
} from '@/lib/evm-send'
import { getEffectiveChainTokens } from '@/lib/rpc'
import { getLocalSecretForWallet, selectCustomChains, selectRpcUrls, selectTokens, selectWallets, useWalletStore } from '@/store/wallets'

export const SendPanel = (): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const customChains = useWalletStore(selectCustomChains)
  const tokens = useWalletStore(selectTokens)
  const rpcUrls = useWalletStore(selectRpcUrls)

  const signingWallets = useMemo(() => wallets.filter((w) => (w.chainFamily ?? 'evm') === 'evm' && w.hasSecret), [wallets])
  const evmChains = useMemo(() => getEvmRegistryChains(customChains), [customChains])

  const [selectedWalletId, setSelectedWalletId] = useState<string>(signingWallets[0]?.id ?? '')
  const [selectedChain, setSelectedChain] = useState<string>('ethereum')
  const [assetKey, setAssetKey] = useState<string>('native')
  const [recipientInput, setRecipientInput] = useState<string>('')
  const [resolvedAddress, setResolvedAddress] = useState<string>('')
  const [reverseEns, setReverseEns] = useState<string | null>(null)
  const [amount, setAmount] = useState<string>('0.01')
  const [perTxLimit, setPerTxLimitState] = useState<string>('10')
  const [addressBook, setAddressBook] = useState<AddressBookEntry[]>(() => getCachedAddressBook())

  const [gasEstimate, setGasEstimate] = useState<EvmSendEstimate | null>(null)
  const [confirmOpen, setConfirmOpen] = useState<boolean>(false)
  const [loginPassword, setLoginPassword] = useState<string>('')
  const [countdownSec, setCountdownSec] = useState<number | null>(null)
  const [busy, setBusy] = useState<boolean>(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [txResult, setTxResult] = useState<EvmBroadcastResult | null>(null)
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const activeWallet = useMemo(() => signingWallets.find((w) => w.id === selectedWalletId) ?? signingWallets[0] ?? null, [signingWallets, selectedWalletId])
  const chainMeta = useMemo(() => getChainRegistryEntry(selectedChain, customChains), [selectedChain, customChains])
  const chainTokens = useMemo(() => getEffectiveChainTokens(selectedChain, tokens), [selectedChain, tokens])
  const selectedToken = useMemo(() => chainTokens.find((t) => t.contractAddress.toLowerCase() === assetKey.toLowerCase()) ?? null, [chainTokens, assetKey])

  useEffect(() => {
    setPerTxLimitState(String(getPerTransactionLimit(10)))
    const unsub = subscribeAddressBook(setAddressBook)
    void fetchAddressBookClient()
    return unsub
  }, [])

  useEffect(() => {
    let active = true
    const resolveRecipient = async (): Promise<void> => {
      const clean = recipientInput.trim()
      if (/^0x[0-9a-fA-F]{40}$/.test(clean)) {
        setResolvedAddress(clean)
        const ens = await lookupEnsNameForAddress(clean, rpcUrls)
        if (active) setReverseEns(ens)
      } else if (isLikelyEnsName(clean)) {
        const addr = await resolveEnsNameToAddress(clean, rpcUrls)
        if (active) {
          setResolvedAddress(addr ?? '')
          setReverseEns(addr ? clean : null)
        }
      } else {
        setResolvedAddress('')
        setReverseEns(null)
      }
    }
    void resolveRecipient()
    return () => { active = false }
  }, [recipientInput, rpcUrls])

  const clearCountdown = (): void => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current)
      countdownTimerRef.current = null
    }
    setCountdownSec(null)
  }

  const handlePrepareSend = async (): Promise<void> => {
    setErrorMsg(null); setTxResult(null)
    if (!activeWallet) { setErrorMsg('Select an EVM wallet with a stored key'); return }
    if (!/^0x[0-9a-fA-F]{40}$/.test(resolvedAddress)) { setErrorMsg('Enter a valid 0x recipient address or .eth ENS name'); return }
    const amtNum = parseFloat(amount)
    const limitNum = parseFloat(perTxLimit) || 10
    setPerTransactionLimit(limitNum)
    if (!Number.isFinite(amtNum) || amtNum <= 0) { setErrorMsg('Amount must be greater than 0'); return }
    if (amtNum > limitNum) {
      setErrorMsg(`Amount (${amtNum}) exceeds configured per-transaction limit (${limitNum}). Adjust the limit if intended.`)
      return
    }
    setBusy(true)
    try {
      const est = await estimateEvmSendGas({
        fromAddress: activeWallet.address, toAddress: resolvedAddress, chain: selectedChain,
        assetType: selectedToken ? 'token' : 'native', tokenAddress: selectedToken?.contractAddress,
        tokenDecimals: selectedToken?.decimals, amount, rpcUrls, customChains,
      })
      setGasEstimate(est)
      setLoginPassword('')
      setConfirmOpen(true)
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gas estimation failed')
    } finally {
      setBusy(false)
    }
  }

  const executeBroadcastNow = async (): Promise<void> => {
    if (!activeWallet) return
    setBusy(true); setErrorMsg(null)
    try {
      const secret = await getLocalSecretForWallet(activeWallet.id)
      if (!secret) throw new Error('Stored secret not found locally for selected wallet')
      const res = await signAndBroadcastEvmTransfer({
        secret, walletType: activeWallet.type, derivationPath: activeWallet.derivationPath,
        chain: selectedChain, toAddress: resolvedAddress, assetType: selectedToken ? 'token' : 'native',
        tokenAddress: selectedToken?.contractAddress, tokenDecimals: selectedToken?.decimals,
        amount, rpcUrls, customChains,
      })
      setTxResult(res)
      setConfirmOpen(false)
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Transaction broadcast failed')
    } finally {
      setBusy(false)
    }
  }

  const handleStartCountdown = async (): Promise<void> => {
    setErrorMsg(null)
    setBusy(true)
    try {
      const ok = await verifyLoginPasswordClient(loginPassword)
      if (!ok) {
        setErrorMsg('Login password verification failed. Please re-enter your password.')
        setBusy(false)
        return
      }
    } catch {
      setErrorMsg('Failed to verify login password.')
      setBusy(false)
      return
    }
    setBusy(false)
    setCountdownSec(10)
    let rem = 10
    countdownTimerRef.current = setInterval(() => {
      rem -= 1
      if (rem <= 0) {
        clearCountdown()
        void executeBroadcastNow()
      } else {
        setCountdownSec(rem)
      }
    }, 1000)
  }

  const handleRefreshTxStatus = async (): Promise<void> => {
    if (!txResult) return
    const nextStatus = await checkEvmTransactionReceiptStatus({ chain: selectedChain, txHash: txResult.txHash, rpcUrls })
    setTxResult({ ...txResult, status: nextStatus })
  }

  return (
    <section className="space-y-6">
      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2">
              <Send className="w-5 h-5 text-sky-400" />
              <span>EVM Local Sign &amp; Hardened Broadcast</span>
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Sign native or ERC-20 transfers locally with stored keys · Enforces Lookalike check, per-transaction limit, password re-entry, and 10-second cancel countdown.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono">
            <span className="text-slate-400">Per-Tx Limit:</span>
            <input type="number" step="any" min="0.0001" value={perTxLimit} onChange={(e) => { setPerTxLimitState(e.target.value); setPerTransactionLimit(parseFloat(e.target.value) || 10) }} className="w-24 px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-slate-100" />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-300">Sender EVM Wallet (Stored Key)</label>
            <select value={activeWallet?.id ?? ''} onChange={(e) => setSelectedWalletId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
              {signingWallets.length === 0 ? <option value="">No EVM wallets with stored key</option> : signingWallets.map((w) => (<option key={w.id} value={w.id}>{w.label} ({w.address.slice(0, 10)}…)</option>))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-300">Chain</label>
            <select value={selectedChain} onChange={(e) => { setSelectedChain(e.target.value); setAssetKey('native') }} className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
              {evmChains.map((c) => (<option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-300">Asset (Native or ERC-20)</label>
            <select value={assetKey} onChange={(e) => setAssetKey(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
              <option value="native">Native {chainMeta.symbol}</option>
              {chainTokens.map((t) => (<option key={t.id} value={t.contractAddress}>{t.symbol} ({t.contractAddress.slice(0, 8)}…)</option>))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">Recipient Address (0x… or .eth ENS or Address Book)</label>
              <select value="" onChange={(e) => { if (e.target.value) setRecipientInput(e.target.value) }} className="px-2 py-0.5 text-[11px] bg-slate-950 border border-slate-800 rounded text-sky-300">
                <option value="">Pick from Address Book ({addressBook.length})…</option>
                {addressBook.map((b) => (<option key={b.id} value={b.address}>{b.label} — {b.address.slice(0, 10)}…</option>))}
              </select>
            </div>
            <input type="text" value={recipientInput} onChange={(e) => setRecipientInput(e.target.value)} placeholder="Paste 0x address or vitalik.eth" className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100" />
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
              {resolvedAddress && <span className="text-emerald-400">Resolved: {resolvedAddress}</span>}
              {reverseEns && <span className="px-1.5 py-0.5 rounded bg-sky-950/80 border border-sky-500/40 text-sky-300">ENS: {reverseEns}</span>}
              {resolvedAddress && <LookalikeBadge address={resolvedAddress} />}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-300">Amount ({selectedToken ? selectedToken.symbol : chainMeta.symbol})</label>
            <input type="number" step="any" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-100" />
          </div>
        </div>

        {errorMsg && <div className="p-3 rounded bg-rose-950/60 border border-rose-500/40 text-xs font-mono text-rose-300">{errorMsg}</div>}

        {txResult && (
          <div className="p-4 rounded bg-emerald-950/60 border border-emerald-500/40 text-xs font-mono space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-emerald-300 font-bold">Broadcasted via {txResult.endpointUsed}</span>
              <span className="px-2 py-0.5 rounded bg-slate-900 text-sky-300 uppercase">{txResult.status}</span>
            </div>
            <div className="text-slate-200 break-all">Tx Hash: {txResult.txHash}</div>
            <div className="flex items-center gap-3">
              <a href={txResult.explorerUrl} target="_blank" rel="noreferrer" className="text-sky-400 underline inline-flex items-center gap-1"><span>View on Explorer</span><ExternalLink className="w-3.5 h-3.5" /></a>
              <button type="button" onClick={() => void handleRefreshTxStatus()} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 text-slate-200 cursor-pointer"><RefreshCw className="w-3 h-3" /><span>Check Receipt</span></button>
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button type="button" disabled={busy || !activeWallet} onClick={() => void handlePrepareSend()} className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer">
            <Send className="w-3.5 h-3.5" />
            <span>{busy ? 'Estimating Gas...' : 'Estimate Gas & Review Confirmation'}</span>
          </button>
        </div>
      </div>

      {confirmOpen && activeWallet && gasEstimate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-700 bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2"><ShieldAlert className="w-4 h-4 text-amber-400" /><span>Confirm EVM Transfer</span></h3>
              <button type="button" onClick={() => { clearCountdown(); setConfirmOpen(false) }} className="text-slate-400 hover:text-slate-200 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <div className="space-y-2 text-xs font-mono">
              <div><span className="text-slate-400">Chain:</span> <span className="text-slate-100 font-semibold">{gasEstimate.chainName}</span></div>
              <div><span className="text-slate-400">From Wallet:</span> <div className="text-slate-200 break-all">{activeWallet.address}</div></div>
              <div>
                <span className="text-slate-400">Full Recipient Address:</span>
                <div className="text-emerald-300 font-semibold break-all">{resolvedAddress}</div>
                <div className="mt-1"><LookalikeBadge address={resolvedAddress} /></div>
              </div>
              <div><span className="text-slate-400">Transfer Amount:</span> <span className="text-slate-100 font-bold">{amount} {selectedToken ? selectedToken.symbol : gasEstimate.nativeSymbol}</span></div>
              <div><span className="text-slate-400">Estimated Fee:</span> <span className="text-sky-300">{gasEstimate.estimatedFeeNative} {gasEstimate.nativeSymbol} ({gasEstimate.gasPriceGwei} Gwei · Gas {gasEstimate.gasLimit})</span></div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-slate-800">
              <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5"><Lock className="w-3.5 h-3.5 text-amber-400" /><span>Re-enter Login Password to Authorize</span></label>
              <input type="password" disabled={countdownSec !== null} value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} placeholder="Enter login password" className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded text-slate-100" />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              {countdownSec !== null ? (
                <button type="button" onClick={clearCountdown} className="w-full py-2.5 text-xs font-bold rounded bg-rose-500 hover:bg-rose-400 text-slate-950 cursor-pointer">
                  Cancel Broadcast ({countdownSec}s remaining — Click to Abort)
                </button>
              ) : (
                <>
                  <button type="button" onClick={() => setConfirmOpen(false)} className="px-3.5 py-2 text-xs rounded bg-slate-800 text-slate-300 cursor-pointer">Cancel</button>
                  <button type="button" disabled={busy || !loginPassword.trim()} onClick={() => void handleStartCountdown()} className="px-4 py-2 text-xs font-semibold rounded bg-emerald-400 hover:bg-emerald-300 text-slate-950 disabled:opacity-40 cursor-pointer">
                    Verify Password &amp; Start 10s Countdown
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
