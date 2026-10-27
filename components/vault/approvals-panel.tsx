// components/vault/approvals-panel.tsx — Token Approvals inspector and local approve(spender, 0) revocation modal
'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, ExternalLink, RefreshCw, ShieldAlert, ShieldCheck, X } from 'lucide-react'
import {
  estimateRevokeApprovalFee, fetchWalletTokenApprovals, signAndBroadcastRevokeApproval,
  type RevokeFeeEstimate, type TokenAllowanceItem,
} from '@/lib/approvals'
import { getEvmRegistryChains } from '@/lib/chains/registry'
import { getLocalSecretForWallet, selectCustomChains, selectRpcUrls, selectTokens, selectWallets, useWalletStore } from '@/store/wallets'

export const ApprovalsPanel = (): React.ReactElement => {
  const wallets = useWalletStore(selectWallets)
  const customChains = useWalletStore(selectCustomChains)
  const tokens = useWalletStore(selectTokens)
  const rpcUrls = useWalletStore(selectRpcUrls)

  const evmWallets = useMemo(() => wallets.filter((w) => (w.chainFamily ?? 'evm') === 'evm'), [wallets])
  const evmChains = useMemo(() => getEvmRegistryChains(customChains), [customChains])

  const [selectedWalletId, setSelectedWalletId] = useState<string>(evmWallets[0]?.id ?? '')
  const [selectedChain, setSelectedChain] = useState<string>('ethereum')
  const [customSpender, setCustomSpender] = useState<string>('')
  const [items, setItems] = useState<TokenAllowanceItem[]>([])
  const [loading, setLoading] = useState<boolean>(false)
  const [hasScanned, setHasScanned] = useState<boolean>(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [revokeTarget, setRevokeTarget] = useState<TokenAllowanceItem | null>(null)
  const [feeEstimate, setFeeEstimate] = useState<RevokeFeeEstimate | null>(null)
  const [signingRevoke, setSigningRevoke] = useState<boolean>(false)
  const [revokeResult, setRevokeResult] = useState<{ txHash: string; explorerUrl: string } | null>(null)

  const activeWallet = useMemo(() => evmWallets.find((w) => w.id === selectedWalletId) ?? evmWallets[0] ?? null, [evmWallets, selectedWalletId])

  const handleManualScan = async (): Promise<void> => {
    if (!activeWallet) return
    setLoading(true); setErrorMsg(null); setRevokeResult(null)
    try {
      const list = await fetchWalletTokenApprovals({ walletAddress: activeWallet.address, chain: selectedChain, tokens, rpcUrls, customChains })
      setItems(list); setHasScanned(true)
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to scan token approvals')
    } finally {
      setLoading(false)
    }
  }

  const handleOpenRevokeConfirm = async (item: TokenAllowanceItem): Promise<void> => {
    if (!activeWallet) return
    setRevokeTarget(item); setFeeEstimate(null); setErrorMsg(null)
    try {
      const est = await estimateRevokeApprovalFee({ walletAddress: activeWallet.address, tokenAddress: item.tokenAddress, spenderAddress: item.spenderAddress, chain: selectedChain, rpcUrls, customChains })
      setFeeEstimate(est)
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to estimate revoke gas fee')
    }
  }

  const handleOpenCustomRevoke = async (): Promise<void> => {
    if (!activeWallet || !/^0x[0-9a-fA-F]{40}$/.test(customSpender.trim())) return
    const firstToken = tokens.find((t) => t.chain === selectedChain) ?? tokens[0]
    if (!firstToken) return
    await handleOpenRevokeConfirm({
      id: `${firstToken.contractAddress}:${customSpender.trim()}`, tokenAddress: firstToken.contractAddress,
      tokenSymbol: firstToken.symbol, tokenDecimals: firstToken.decimals, spenderAddress: customSpender.trim(),
      spenderLabel: 'Manual Spender Target', rawAllowance: '1', formattedAllowance: 'Manual Revoke (0)',
      isUnlimited: true, lastUsedTime: null, explorerUrl: '',
    })
  }

  const handleConfirmRevoke = async (): Promise<void> => {
    if (!activeWallet || !revokeTarget) return
    setSigningRevoke(true); setErrorMsg(null)
    try {
      const secret = await getLocalSecretForWallet(activeWallet.id)
      if (!secret) throw new Error('No local private key or seed stored for this wallet to sign approve(spender, 0)')
      const res = await signAndBroadcastRevokeApproval({
        secret, walletType: activeWallet.type, derivationPath: activeWallet.derivationPath,
        chain: selectedChain, tokenAddress: revokeTarget.tokenAddress, spenderAddress: revokeTarget.spenderAddress,
        rpcUrls, customChains,
      })
      setRevokeResult({ txHash: res.txHash, explorerUrl: res.explorerUrl })
      setItems((prev) => prev.filter((x) => x.id !== revokeTarget.id))
      setRevokeTarget(null)
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Revoke broadcast failed')
    } finally {
      setSigningRevoke(false)
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-400" />
              <span>ERC-20 Token Approvals &amp; Revocation</span>
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Manual refresh only · Lists allowances from Approval events via Etherscan proxy / RPC logs and signs <code className="text-sky-300">approve(spender, 0)</code> locally.
            </p>
          </div>
          <button type="button" disabled={!activeWallet || loading} onClick={() => void handleManualScan()} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-40 rounded-md cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Scanning Allowances...' : 'Manual Refresh Allowances'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-800">
          <select value={activeWallet?.id ?? ''} onChange={(e) => setSelectedWalletId(e.target.value)} className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
            {evmWallets.length === 0 ? <option value="">No EVM wallets in Vault</option> : evmWallets.map((w) => (<option key={w.id} value={w.id}>{w.label} ({w.address}) {w.hasSecret ? '🔑' : '(Watch)'}</option>))}
          </select>

          <select value={selectedChain} onChange={(e) => setSelectedChain(e.target.value)} className="px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-md text-slate-200">
            {evmChains.map((c) => (<option key={c.id} value={c.id}>{c.name} ({c.symbol})</option>))}
          </select>

          <div className="flex items-center gap-2">
            <input type="text" value={customSpender} onChange={(e) => setCustomSpender(e.target.value)} placeholder="Custom spender 0x… to revoke" className="flex-1 px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-md text-slate-200" />
            <button type="button" disabled={!activeWallet || !/^0x[0-9a-fA-F]{40}$/.test(customSpender.trim())} onClick={() => void handleOpenCustomRevoke()} className="px-3 py-2 text-xs font-semibold text-rose-200 bg-rose-950/70 hover:bg-rose-900 border border-rose-500/40 rounded-md disabled:opacity-40 cursor-pointer">
              Revoke 0x
            </button>
          </div>
        </div>

        {errorMsg && <div className="p-3 rounded bg-rose-950/60 border border-rose-500/40 text-xs text-rose-300 font-mono">{errorMsg}</div>}
        {revokeResult && (
          <div className="p-3 rounded bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-300 font-mono flex items-center justify-between">
            <span>Broadcasted approve(spender, 0): {revokeResult.txHash}</span>
            <a href={revokeResult.explorerUrl} target="_blank" rel="noreferrer" className="underline inline-flex items-center gap-1"><span>View Tx</span><ExternalLink className="w-3.5 h-3.5" /></a>
          </div>
        )}

        {!hasScanned ? (
          <div className="py-10 text-center text-xs text-slate-400 font-mono">
            Select an EVM wallet and chain above, then click &ldquo;Manual Refresh Allowances&rdquo; to inspect active ERC-20 token approvals.
          </div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <ShieldCheck className="w-7 h-7 text-emerald-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-200">No active non-zero token allowances detected</p>
            <p className="text-xs text-slate-400 font-mono">Checked Approval events and router contracts on {selectedChain}.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 bg-slate-950/60">
                  <th className="py-2.5 px-3">Token</th>
                  <th className="py-2.5 px-3">Spender Address</th>
                  <th className="py-2.5 px-3">Allowance Amount</th>
                  <th className="py-2.5 px-3">Last Used</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-900/40">
                    <td className="py-3 px-3"><div className="font-semibold text-slate-100">{item.tokenSymbol}</div><div className="text-[11px] text-slate-500">{item.tokenAddress}</div></td>
                    <td className="py-3 px-3">
                      <div className="text-slate-200">{item.spenderLabel}</div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                        <span>{item.spenderAddress}</span>
                        <a href={item.explorerUrl} target="_blank" rel="noreferrer" className="text-sky-400 hover:underline inline-flex items-center gap-0.5"><span>Explorer</span><ExternalLink className="w-3 h-3" /></a>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5">
                        <span className={item.isUnlimited ? 'text-rose-300 font-bold' : 'text-slate-100'}>{item.formattedAllowance}</span>
                        {item.isUnlimited && <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-950/80 border border-rose-500/50 text-[10px] text-rose-300 uppercase"><AlertTriangle className="w-3 h-3" /><span>Unlimited</span></span>}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-400">{item.lastUsedTime ? new Date(item.lastUsedTime).toLocaleString() : 'Unknown'}</td>
                    <td className="py-3 px-3 text-right">
                      <button type="button" onClick={() => void handleOpenRevokeConfirm(item)} className="px-3 py-1.5 rounded bg-rose-950/80 hover:bg-rose-900 border border-rose-500/50 text-rose-200 font-semibold cursor-pointer">Revoke</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {revokeTarget && activeWallet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-700 bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-100">Confirm ERC-20 Allowance Revocation — approve(spender, 0)</h3>
              <button type="button" onClick={() => setRevokeTarget(null)} className="text-slate-400 hover:text-slate-200 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-2 text-xs font-mono">
              <div><span className="text-slate-400">Owner Wallet:</span> <div className="text-slate-100 break-all">{activeWallet.address}</div></div>
              <div><span className="text-slate-400">Token Contract ({revokeTarget.tokenSymbol}):</span> <div className="text-slate-100 break-all">{revokeTarget.tokenAddress}</div></div>
              <div><span className="text-slate-400">Spender Address:</span> <div className="text-rose-300 break-all">{revokeTarget.spenderAddress}</div></div>
              <div><span className="text-slate-400">Calldata Action:</span> <span className="text-emerald-300">approve({revokeTarget.spenderAddress}, 0)</span></div>
              <div><span className="text-slate-400">Estimated Network Fee:</span> <span className="text-sky-300">{feeEstimate ? `${feeEstimate.estimatedFeeNative} ${feeEstimate.nativeSymbol} (gas limit ${feeEstimate.gasLimit})` : 'Calculating...'}</span></div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setRevokeTarget(null)} className="px-3.5 py-2 text-xs rounded bg-slate-800 text-slate-300 cursor-pointer">Cancel</button>
              <button type="button" disabled={signingRevoke} onClick={() => void handleConfirmRevoke()} className="px-4 py-2 text-xs font-semibold rounded bg-rose-500 hover:bg-rose-400 text-slate-950 disabled:opacity-40 cursor-pointer">
                {signingRevoke ? 'Signing & Broadcasting...' : 'Sign Locally & Broadcast Revoke'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
