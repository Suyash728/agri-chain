import React, { useState, useEffect, useMemo } from 'react';
import {
  Blocks,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Search,
  Copy,
  Check,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Sparkles,
  FileCode2,
  Activity,
  X,
} from 'lucide-react';
import { API_BASE_URL } from '../utils/api';
import { formatInr } from '../Farmer/utils/format';

function formatArgValue(key, val) {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  const lowKey = String(key || '').toLowerCase();
  if (lowKey.includes('paise') && !Number.isNaN(Number(val))) {
    return `${formatInr(val)} (${Number(val).toLocaleString('en-IN')} paise)`;
  }
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

export const BlockchainExplorerPanel = ({
  blockchainData,
  loadingExplorer,
  onRefresh,
  expandedBlocks,
  setExpandedBlocks,
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [contractFilter, setContractFilter] = useState('ALL');
  const [blocksWithTxsOnly, setBlocksWithTxsOnly] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);

  const [inspectedTx, setInspectedTx] = useState(null);
  const [inspectedBlock, setInspectedBlock] = useState(null);
  const [inspectBusy, setInspectBusy] = useState(false);
  const [inspectError, setInspectError] = useState(null);
  const [copiedKey, setCopiedKey] = useState('');

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const timer = setInterval(() => {
      if (onRefresh) onRefresh();
    }, 8000);
    return () => clearInterval(timer);
  }, [autoRefresh, onRefresh]);

  const blocks = blockchainData?.blocks || [];
  const agrichainTxs = blockchainData?.agrichainTransactions || [];
  const explorerBaseUrl = blockchainData?.explorerBaseUrl || null;
  const totalGasRecent = blocks.reduce((acc, b) => acc + Number(b.gasUsed || 0), 0);
  const totalSettledPaise = agrichainTxs.reduce((acc, t) => acc + Number(t.amountPaise || 0), 0);

  const handleCopy = async (key, text) => {
    try {
      await navigator.clipboard.writeText(String(text));
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1500);
    } catch (_) {}
  };

  const inspectLiveTx = async (txHash) => {
    if (!txHash) return;
    setInspectBusy(true);
    setInspectError(null);
    setInspectedBlock(null);
    try {
      const res = await fetch(`${API_BASE_URL}/admin/blockchain/tx/${encodeURIComponent(txHash)}`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || `Failed to inspect ${txHash}`);
      setInspectedTx(body);
    } catch (err) {
      setInspectError(err.message);
    } finally {
      setInspectBusy(false);
    }
  };

  const inspectLiveBlock = async (blockNum) => {
    if (blockNum === null || blockNum === undefined) return;
    setInspectBusy(true);
    setInspectError(null);
    setInspectedTx(null);
    try {
      const res = await fetch(`${API_BASE_URL}/admin/blockchain/block/${Number(blockNum)}`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || `Failed to inspect block #${blockNum}`);
      setInspectedBlock(body.block || null);
    } catch (err) {
      setInspectError(err.message);
    } finally {
      setInspectBusy(false);
    }
  };

  const handleLookupSubmit = (e) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    if (/^0x[0-9a-fA-F]{64}$/.test(q)) {
      inspectLiveTx(q);
      return;
    }
    if (/^#?\d+$/.test(q)) {
      inspectLiveBlock(Number(q.replace('#', '')));
    }
  };

  const filteredIndexedTxs = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    return agrichainTxs.filter((tx) => {
      if (contractFilter !== 'ALL' && tx.contractName !== contractFilter) return false;
      if (!q || /^0x[0-9a-fA-F]{64}$/.test(q) || /^#?\d+$/.test(q)) return true;
      return (
        String(tx.batchId || '').toLowerCase().includes(q) ||
        String(tx.cropName || '').toLowerCase().includes(q) ||
        String(tx.txHash || '').toLowerCase().includes(q) ||
        String(tx.contractName || '').toLowerCase().includes(q) ||
        String(tx.functionName || '').toLowerCase().includes(q) ||
        String(tx.eventType || '').toLowerCase().includes(q) ||
        String(tx.remark || '').toLowerCase().includes(q)
      );
    });
  }, [agrichainTxs, contractFilter, searchInput]);

  const displayedBlocks = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    return blocks.filter((blk) => {
      if (blocksWithTxsOnly && Number(blk.txCount || 0) === 0 && Number(blk.agrichainTxCount || 0) === 0) {
        return false;
      }
      if (!q || /^0x[0-9a-fA-F]{64}$/.test(q) || /^#?\d+$/.test(q)) return true;
      if (String(blk.number).includes(q) || String(blk.hash || '').toLowerCase().includes(q)) return true;
      return (blk.transactions || []).some(
        (tx) =>
          String(tx.txHash || '').toLowerCase().includes(q) ||
          String(tx.contractName || '').toLowerCase().includes(q) ||
          String(tx.functionName || '').toLowerCase().includes(q) ||
          (tx.events || []).some((ev) => String(ev.event || '').toLowerCase().includes(q))
      );
    });
  }, [blocks, blocksWithTxsOnly, searchInput]);

  return (
    <div className="space-y-5">
      {/* Live RPC Telemetry Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 shadow-xs">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#666057] block">
            EVM Node Status
          </span>
          <span
            className={`text-base sm:text-lg font-extrabold mt-1 inline-flex items-center gap-1.5 ${
              blockchainData?.connected ? 'text-[#1E7E34]' : 'text-red-700'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                blockchainData?.connected ? 'bg-[#1E7E34]' : 'bg-red-600'
              }`}
            />
            {blockchainData?.connected ? 'Connected (Live RPC)' : 'Disconnected'}
          </span>
          <span className="text-[11px] font-semibold text-[#666057] block mt-0.5 truncate">
            {blockchainData?.network || 'localhost'} • Chain ID {blockchainData?.chainId ?? '—'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => blockchainData?.latestBlock && inspectLiveBlock(blockchainData.latestBlock)}
          className="text-left bg-white rounded-2xl border border-[#E6E1D5] hover:border-[#3D4E2A] p-4 shadow-xs transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#666057] block">
            Latest Mined Block
          </span>
          <span className="text-2xl font-extrabold font-mono text-[#3D4E2A] mt-1 block">
            #{blockchainData?.latestBlock ?? 0}
          </span>
          <span className="text-[11px] font-semibold text-[#556B2F] block mt-0.5">
            Click to inspect block header
          </span>
        </button>

        <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 shadow-xs">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#666057] block">
            AgriChain On-Chain Txs
          </span>
          <span className="text-2xl font-extrabold font-mono text-[#2D2620] mt-1 block">
            {agrichainTxs.length}
          </span>
          <span className="text-[11px] font-mono font-bold text-[#3D4E2A] block mt-0.5 truncate">
            Settled: {formatInr(totalSettledPaise)}
          </span>
        </div>

        <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 shadow-xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#666057] block">
              Recent Window Gas
            </span>
            <span className="text-xl font-extrabold font-mono text-[#2D2620] mt-1 block truncate">
              {totalGasRecent.toLocaleString('en-IN')}
            </span>
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`mt-1 inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full border cursor-pointer ${
                autoRefresh
                  ? 'bg-[#EBF3E8] text-[#1E4620] border-[#B7D7B2]'
                  : 'bg-[#FAF7F0] text-[#666057] border-[#E6E1D5]'
              }`}
            >
              <Activity className="w-3 h-3" />
              {autoRefresh ? 'Live Poll (8s)' : 'Manual Sync'}
            </button>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="p-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] hover:bg-[#F4F5E6] cursor-pointer flex-shrink-0"
            title="Refresh Blocks"
          >
            <RefreshCw className={`w-4 h-4 text-[#3D4E2A] ${loadingExplorer ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Live RPC Lookup & Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 shadow-xs space-y-3">
        <form onSubmit={handleLookupSubmit} className="flex flex-wrap items-center gap-2.5">
          <div className="flex-1 min-w-[240px] flex items-center gap-2 bg-[#FAF7F0] border border-[#E6E1D5] rounded-xl px-3.5 py-2.5">
            <Search className="w-4 h-4 text-[#666057] flex-shrink-0" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Paste 0x... TxHash or Block # to inspect live, or filter by Batch ID / Contract / Event..."
              className="w-full text-xs text-[#2D2620] bg-transparent focus:outline-none font-mono"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="text-[#666057] hover:text-[#2D2620] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={inspectBusy}
            className="px-4 py-2.5 rounded-xl bg-[#3D4E2A] hover:bg-[#2A371B] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {inspectBusy ? 'Querying RPC...' : 'Inspect On-Chain'}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {['ALL', 'ProductRegistry', 'CustodyTransfer', 'INRWalletLedger', 'ColdChainMonitor'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setContractFilter(c)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                  contractFilter === c
                    ? 'bg-[#3D4E2A] text-white'
                    : 'bg-[#FAF7F0] text-[#666057] border border-[#E6E1D5] hover:bg-[#F4F5E6]'
                }`}
              >
                {c === 'ALL' ? 'All Contracts' : c}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#666057] cursor-pointer">
            <input
              type="checkbox"
              checked={blocksWithTxsOnly}
              onChange={(e) => setBlocksWithTxsOnly(e.target.checked)}
              className="rounded border-[#E6E1D5] text-[#3D4E2A]"
            />
            <span>Hide empty blocks in stream</span>
          </label>
        </div>
      </div>

      {inspectError && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
          {inspectError}
        </div>
      )}

      {/* On-Demand Live Transaction Inspector Panel */}
      {inspectedTx && (
        <div
          data-testid="live-tx-inspector"
          className="bg-white rounded-3xl border-2 border-[#3D4E2A] p-5 shadow-sm space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EBF3E8] text-[#1E4620] border border-[#B7D7B2] font-extrabold">
                {inspectedTx.status === 1 ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" /> SUCCESS (status=1)
                  </>
                ) : (
                  <>
                    <XCircle className="w-3.5 h-3.5 text-red-700" /> REVERTED (status=0)
                  </>
                )}
              </span>
              <span className="font-mono font-extrabold text-[#3D4E2A] bg-[#F4F5E6] border border-[#C2CBAD] px-2.5 py-1 rounded-lg">
                {inspectedTx.contractName}.{inspectedTx.functionName}
              </span>
              <span className="font-bold text-[#2D2620]">
                {inspectedTx.fromRole} → {inspectedTx.toRole}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {explorerBaseUrl && (
                <a
                  href={`${explorerBaseUrl}/tx/${inspectedTx.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] hover:bg-[#F4F5E6] font-bold text-[#3D4E2A] inline-flex items-center gap-1"
                >
                  <span>Polygonscan</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setInspectedTx(null)}
                className="p-1.5 rounded-lg bg-[#FAF7F0] border border-[#E6E1D5] hover:bg-[#F4F5E6] cursor-pointer"
              >
                <X className="w-3.5 h-3.5 text-[#666057]" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-[#FAF7F0] p-3.5 rounded-2xl border border-[#E6E1D5] font-mono">
            <div className="md:col-span-2">
              <span className="text-[10px] font-bold uppercase text-[#666057] block">Transaction Hash</span>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[#2D2620] font-bold break-all text-[11px]">{inspectedTx.txHash}</span>
                <button
                  type="button"
                  onClick={() => handleCopy('insp-tx', inspectedTx.txHash)}
                  className="p-1 rounded bg-white border border-[#E6E1D5] cursor-pointer flex-shrink-0"
                >
                  {copiedKey === 'insp-tx' ? <Check className="w-3 h-3 text-[#1E7E34]" /> : <Copy className="w-3 h-3 text-[#666057]" />}
                </button>
              </div>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-[#666057] block">Block & Timestamp</span>
              <button
                type="button"
                onClick={() => inspectedTx.blockNumber && inspectLiveBlock(inspectedTx.blockNumber)}
                className="text-[#3D4E2A] font-extrabold hover:underline cursor-pointer mt-0.5 block"
              >
                Block #{inspectedTx.blockNumber ?? '—'}
              </button>
              <span className="text-[10px] text-[#666057] block">{inspectedTx.timestampIso || '—'}</span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-[#666057] block">Gas & Value Settled</span>
              <span className="font-extrabold text-[#2D2620] block mt-0.5">
                {Number(inspectedTx.gasUsed || 0).toLocaleString('en-IN')} gas
              </span>
              <span className="text-[10px] text-[#1E4620] font-bold block">
                {inspectedTx.paiseSettled > 0 ? `Settled ${formatInr(inspectedTx.paiseSettled)}` : `Events: ${inspectedTx.events?.length || 0}`}
              </span>
            </div>
          </div>

          {inspectedTx.args && Object.keys(inspectedTx.args).length > 0 && (
            <div className="space-y-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#666057] block">
                Decoded Input Parameters
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-[#FAF7F0] p-3 rounded-2xl border border-[#E6E1D5]">
                {Object.entries(inspectedTx.args).map(([k, v]) => (
                  <div key={k} className="bg-white rounded-xl border border-[#E6E1D5] px-3 py-2 font-mono">
                    <span className="text-[10px] font-bold text-[#666057] block">{k}</span>
                    <span className="text-[11px] font-bold text-[#2D2620] break-all">
                      {formatArgValue(k, v)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {inspectedTx.events && inspectedTx.events.length > 0 && (
            <div className="space-y-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#666057] block">
                Decoded Solidity Events ({inspectedTx.events.length})
              </span>
              {inspectedTx.events.map((ev, idx) => (
                <div key={idx} className="p-3 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-extrabold text-[#3D4E2A]">
                      {ev.contract}.{ev.event}
                    </span>
                    <span className="text-[10px] font-bold text-[#666057]">Event #{idx + 1}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono">
                    {Object.entries(ev.args || {}).map(([k, v]) => (
                      <div key={k} className="bg-white rounded-lg border border-[#E6E1D5] px-2.5 py-1.5">
                        <span className="text-[10px] text-[#666057] block">{k}</span>
                        <span className="text-[11px] font-bold text-[#2D2620] break-all">
                          {formatArgValue(k, v)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* On-Demand Live Block Inspector Panel */}
      {inspectedBlock && (
        <div className="bg-white rounded-3xl border-2 border-[#3D4E2A] p-5 shadow-sm space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-extrabold text-white bg-[#3D4E2A] px-2.5 py-1 rounded-lg">
                Inspected Block #{inspectedBlock.number}
              </span>
              <span className="font-mono text-[#666057]">{inspectedBlock.timestampIso}</span>
            </div>
            <button
              type="button"
              onClick={() => setInspectedBlock(null)}
              className="p-1.5 rounded-lg bg-[#FAF7F0] border border-[#E6E1D5] cursor-pointer"
            >
              <X className="w-3.5 h-3.5 text-[#666057]" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-[#FAF7F0] p-3 rounded-2xl border border-[#E6E1D5] font-mono text-[11px]">
            <div>
              <span className="text-[10px] text-[#666057] block">Block Hash</span>
              <span className="font-bold text-[#2D2620] break-all">{inspectedBlock.hash}</span>
            </div>
            <div>
              <span className="text-[10px] text-[#666057] block">Parent Hash</span>
              <span className="font-bold text-[#2D2620] break-all">{inspectedBlock.parentHash}</span>
            </div>
            <div>
              <span className="text-[10px] text-[#666057] block">Gas Used / Limit</span>
              <span className="font-bold text-[#2D2620]">
                {Number(inspectedBlock.gasUsed || 0).toLocaleString('en-IN')} / {Number(inspectedBlock.gasLimit || 0).toLocaleString('en-IN')} ({inspectedBlock.txCount} total txs)
              </span>
            </div>
          </div>
          {(inspectedBlock.transactions || []).length > 0 && (
            <div className="space-y-2">
              {inspectedBlock.transactions.map((tx) => (
                <div key={tx.txHash} className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-extrabold text-[#3D4E2A]">{tx.contractName}.{tx.functionName}</span>
                    <span className="font-mono text-[#666057] block text-[11px]">{tx.txHash}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => inspectLiveTx(tx.txHash)}
                    className="px-3 py-1.5 rounded-lg bg-[#3D4E2A] text-white font-bold cursor-pointer"
                  >
                    Decode Tx
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* AgriChain Indexed On-Chain Transactions (Always preserves historical Amoy & Local txs) */}
      <div className="bg-white rounded-3xl border border-[#E6E1D5] p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-[#2D2620] flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-[#3D4E2A]" />
              <span>AgriChain Smart Contract Transactions ({filteredIndexedTxs.length})</span>
            </h2>
            <p className="text-xs text-[#666057]">
              Persistent index of every AgriChain EVM receipt across batches, wallets & ESP32 anchors — click Inspect for live RPC decoding
            </p>
          </div>
        </div>

        {filteredIndexedTxs.length === 0 ? (
          <div className="p-5 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] text-center text-xs text-[#666057]">
            No AgriChain contract transactions match the current filter.
          </div>
        ) : (
          <div className="space-y-2">
            {filteredIndexedTxs.slice(0, 20).map((tx) => (
              <div
                key={tx.id}
                className="p-3.5 rounded-2xl bg-[#FAF7F0]/80 border border-[#E6E1D5] flex flex-wrap items-center justify-between gap-3 text-xs hover:border-[#7A8B52] transition-colors"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-extrabold text-[#3D4E2A] bg-white border border-[#C2CBAD] px-2 py-0.5 rounded-md">
                      {tx.contractName || 'CustodyTransfer'}.{tx.functionName || tx.eventType}
                    </span>
                    {tx.batchId && (
                      <span className="font-mono font-extrabold text-[#2D2620] bg-white border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                        {tx.batchId}
                      </span>
                    )}
                    {tx.cropName && <span className="font-bold text-[#2D2620]">{tx.cropName}</span>}
                    {tx.amountPaise > 0 && (
                      <span className="font-mono font-extrabold text-[#1E4620] bg-[#EBF3E8] border border-[#B7D7B2] px-2 py-0.5 rounded-full">
                        {formatInr(tx.amountPaise)}
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-[#666057] flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    <span>Block #{tx.blockNumber ?? '—'}</span>
                    <span>{Number(tx.gasUsed || 0).toLocaleString('en-IN')} gas</span>
                    <span>{tx.occurredAt}</span>
                    <span className="truncate max-w-[260px]">{tx.txHash}</span>
                  </div>
                  {tx.remark && <p className="text-[11px] text-[#666057]">{tx.remark}</p>}
                </div>

                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(`tx-${tx.id}`, tx.txHash)}
                    className="p-2 rounded-xl bg-white border border-[#E6E1D5] hover:bg-[#F4F5E6] cursor-pointer"
                    title="Copy TxHash"
                  >
                    {copiedKey === `tx-${tx.id}` ? <Check className="w-3.5 h-3.5 text-[#1E7E34]" /> : <Copy className="w-3.5 h-3.5 text-[#666057]" />}
                  </button>
                  {explorerBaseUrl && tx.txHash && (
                    <a
                      href={`${explorerBaseUrl}/tx/${tx.txHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="p-2 rounded-xl bg-white border border-[#E6E1D5] hover:bg-[#F4F5E6] text-[#3D4E2A]"
                      title="Open on Polygonscan Amoy"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => inspectLiveTx(tx.txHash)}
                    className="px-3 py-1.5 rounded-xl bg-[#3D4E2A] hover:bg-[#2A371B] text-white font-extrabold cursor-pointer inline-flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Inspect Live Receipt</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Mined Blocks Stream */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-[#2D2620] flex items-center gap-2">
            <Blocks className="w-4 h-4 text-[#3D4E2A]" />
            <span>Live Mined Blocks Window ({displayedBlocks.length})</span>
          </h2>
        </div>

        {displayedBlocks.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E6E1D5] p-8 text-center text-xs text-[#666057]">
            {loadingExplorer ? 'Querying EVM node...' : 'No mined blocks match your filter.'}
          </div>
        ) : (
          displayedBlocks.map((blk) => {
            const isExpanded = Boolean(expandedBlocks[blk.number]);
            const gasPct =
              blk.gasLimit > 0
                ? Math.min(100, Math.round((Number(blk.gasUsed || 0) / Number(blk.gasLimit)) * 100))
                : 0;
            return (
              <div
                key={blk.number}
                data-block-number={blk.number}
                className="bg-white rounded-2xl border border-[#E6E1D5] shadow-xs overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedBlocks((prev) => ({ ...prev, [blk.number]: !prev[blk.number] }))
                  }
                  className="w-full p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-[#FAF7F0]/70 transition-colors cursor-pointer"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-white bg-[#3D4E2A] px-2.5 py-0.5 rounded-md">
                        Block #{blk.number}
                      </span>
                      <span className="font-mono text-xs text-[#2D2620] font-bold">
                        {blk.hash?.slice(0, 18)}...{blk.hash?.slice(-8)}
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#FAF7F0] border border-[#E6E1D5] text-[#666057]">
                        {blk.txCount} Tx{blk.txCount === 1 ? '' : 's'}
                      </span>
                      {blk.agrichainTxCount > 0 && (
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#EBF3E8] text-[#1E4620] border border-[#B7D7B2]">
                          {blk.agrichainTxCount} AgriChain
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-[#666057]">
                      Parent: {blk.parentHash?.slice(0, 14)}... • {blk.timestampIso}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right text-xs font-mono">
                      <span className="font-bold text-[#2D2620] block">
                        {Number(blk.gasUsed || 0).toLocaleString('en-IN')} gas ({gasPct}%)
                      </span>
                      <div className="w-24 h-1.5 rounded-full bg-[#E6E1D5] overflow-hidden mt-1 ml-auto">
                        <div className="h-full bg-[#3D4E2A]" style={{ width: `${gasPct}%` }} />
                      </div>
                    </div>
                    <div className="w-8 h-8 rounded-full bg-[#FAF7F0] border border-[#E6E1D5] flex items-center justify-center text-[#666057]">
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </div>
                  </div>
                </button>

                {isExpanded && (
                  <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-[#E6E1D5] bg-[#FAF7F0]/50 space-y-3 text-xs">
                    {blk.transactions.length === 0 ? (
                      <p className="text-[#666057]">
                        {blk.txCount === 0
                          ? 'Empty block (0 transactions).'
                          : `${blk.txCount} unrelated network transaction(s) in this block; no AgriChain contract calls.`}
                      </p>
                    ) : (
                      blk.transactions.map((tx) => (
                        <div
                          key={tx.txHash}
                          className="bg-white rounded-2xl border border-[#E6E1D5] p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-extrabold text-[#3D4E2A] bg-[#F4F5E6] border border-[#C2CBAD] px-2.5 py-0.5 rounded-md">
                                {tx.contractName}.{tx.functionName}
                              </span>
                              <span className="text-[11px] font-bold text-[#2D2620]">
                                {tx.fromRole} → {tx.toRole}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 font-mono">
                              {tx.paiseSettled > 0 && (
                                <span className="font-extrabold text-[#1E7E34] bg-[#EBF3E8] border border-[#B7D7B2] px-2 py-0.5 rounded-full">
                                  Settled {formatInr(tx.paiseSettled)} ({tx.paiseSettled} paise)
                                </span>
                              )}
                              <span className="text-[#666057]">
                                {Number(tx.gasUsed || 0).toLocaleString('en-IN')} gas
                              </span>
                              <button
                                type="button"
                                onClick={() => inspectLiveTx(tx.txHash)}
                                className="px-2.5 py-1 rounded-lg bg-[#FAF7F0] border border-[#E6E1D5] hover:bg-[#F4F5E6] text-[#3D4E2A] font-bold cursor-pointer"
                              >
                                Full Decode
                              </button>
                            </div>
                          </div>

                          <div className="font-mono text-[11px] text-[#666057] break-all flex flex-wrap items-center gap-2">
                            <span>
                              TxHash: <strong className="text-[#2D2620]">{tx.txHash}</strong>
                            </span>
                            {explorerBaseUrl && (
                              <a
                                href={`${explorerBaseUrl}/tx/${tx.txHash}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[#3D4E2A] font-bold inline-flex items-center gap-0.5 hover:underline"
                              >
                                Polygonscan <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>

                          {tx.args && Object.keys(tx.args).length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1 font-mono">
                              {Object.entries(tx.args).map(([k, v]) => (
                                <div key={k} className="bg-[#FAF7F0] rounded-xl border border-[#E6E1D5] px-2.5 py-1.5">
                                  <span className="text-[10px] font-bold text-[#666057] block">{k}</span>
                                  <span className="text-[11px] font-bold text-[#2D2620] break-all">
                                    {formatArgValue(k, v)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {tx.events && tx.events.length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#666057] block">
                                Decoded Solidity Events ({tx.events.length})
                              </span>
                              {tx.events.map((ev, eIdx) => (
                                <div
                                  key={`${ev.event}-${eIdx}`}
                                  className="p-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] font-mono text-[11px] space-y-1.5"
                                >
                                  <div className="font-extrabold text-[#3D4E2A]">{ev.event}</div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                    {Object.entries(ev.args || {}).map(([k, v]) => (
                                      <div key={k} className="bg-white rounded-lg border border-[#E6E1D5] px-2 py-1">
                                        <span className="text-[10px] text-[#666057]">{k}: </span>
                                        <span className="text-[#2D2620] font-bold break-all">
                                          {formatArgValue(k, v)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
