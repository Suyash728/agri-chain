import React, { useState, useEffect, useCallback } from 'react';
import {
  Blocks,
  FileCode2,
  DatabaseZap,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  PauseCircle,
  PlayCircle,
  Wallet,
  Sparkles,
  Trash2,
  ArrowRight,
  Cpu,
} from 'lucide-react';
import { API_BASE_URL } from '../utils/api';
import { formatInr } from '../Farmer/utils/format';

export const AdminPortalView = ({ currentTab = 'explorer', onSelectTab }) => {
  const activeTab = ['explorer', 'contracts', 'seed-reset'].includes(currentTab)
    ? currentTab
    : 'explorer';

  const [blockchainData, setBlockchainData] = useState(null);
  const [contractsData, setContractsData] = useState(null);
  const [loadingExplorer, setLoadingExplorer] = useState(false);
  const [loadingContracts, setLoadingContracts] = useState(false);
  const [expandedBlocks, setExpandedBlocks] = useState({});
  const [copiedKey, setCopiedKey] = useState('');

  // Seeder & Reset state
  const [seeding, setSeeding] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [hardResetEvm, setHardResetEvm] = useState(false);
  const [confirmReset, setConfirmReset] = useState('');
  const [adminToken, setAdminToken] = useState('');
  const [actionResult, setActionResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [pausingContract, setPausingContract] = useState('');

  const loadBlockchain = useCallback(async () => {
    setLoadingExplorer(true);
    try {
      const res = await fetch(`${API_BASE_URL}/admin/blockchain?limit=20`);
      if (res.ok) {
        const data = await res.json();
        setBlockchainData(data);
        // Auto-expand up to the latest 3 blocks that contain transactions if none visible is open
        const withTxsList = (data.blocks || []).filter((b) => b.txCount > 0).slice(0, 3);
        if (withTxsList.length > 0) {
          setExpandedBlocks((prev) => {
            const anyVisibleOpen = (data.blocks || []).some((b) => prev[b.number]);
            if (anyVisibleOpen) return prev;
            const next = { ...prev };
            for (const blk of withTxsList) next[blk.number] = true;
            return next;
          });
        } else if (data.blocks?.[0]) {
          setExpandedBlocks((prev) => ({ ...prev, [data.blocks[0].number]: true }));
        }
      }
    } catch (_) {}
    finally {
      setLoadingExplorer(false);
    }
  }, []);

  const loadContracts = useCallback(async () => {
    setLoadingContracts(true);
    try {
      const res = await fetch(`${API_BASE_URL}/admin/contracts`);
      if (res.ok) {
        setContractsData(await res.json());
      }
    } catch (_) {}
    finally {
      setLoadingContracts(false);
    }
  }, []);

  useEffect(() => {
    loadBlockchain();
    loadContracts();
    const onUpdated = () => {
      loadBlockchain();
      loadContracts();
    };
    window.addEventListener('agrichain-data-updated', onUpdated);
    window.addEventListener('agrichain-data-reset', onUpdated);
    return () => {
      window.removeEventListener('agrichain-data-updated', onUpdated);
      window.removeEventListener('agrichain-data-reset', onUpdated);
    };
  }, [loadBlockchain, loadContracts]);

  const handleCopy = async (key, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1500);
    } catch (_) {}
  };

  const buildAdminHeaders = (extra = {}) => {
    const h = { ...extra };
    if (adminToken.trim()) h['X-Admin-Token'] = adminToken.trim();
    return h;
  };

  const handleTogglePause = async (contractName, isPaused) => {
    setPausingContract(contractName);
    setErrorMsg(null);
    try {
      const ep = isPaused ? '/admin/contracts/unpause' : '/admin/contracts/pause';
      const res = await fetch(`${API_BASE_URL}${ep}`, {
        method: 'POST',
        headers: buildAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ contract: contractName }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || 'Contract state toggle failed');
      await Promise.all([loadContracts(), loadBlockchain()]);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setPausingContract('');
    }
  };

  const handleFundRole = async (roleKey) => {
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE_URL}/admin/wallets/fund`, {
        method: 'POST',
        headers: buildAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ role: roleKey, amount_paise: 1_000_000 }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || 'Wallet funding failed');
      }
      await Promise.all([loadContracts(), loadBlockchain()]);
      window.dispatchEvent(new CustomEvent('agrichain-data-updated'));
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleSeedOnChain = async () => {
    setSeeding(true);
    setErrorMsg(null);
    setActionResult(null);
    try {
      const res = await fetch(`${API_BASE_URL}/admin/seed?reset_first=true&reset_chain=false`, {
        method: 'POST',
        headers: buildAdminHeaders(),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || 'On-chain seeding failed');

      setActionResult({ type: 'seed', data: body });
      await Promise.all([loadBlockchain(), loadContracts()]);
      window.dispatchEvent(new CustomEvent('agrichain-data-updated'));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSeeding(false);
    }
  };

  const handleSystemReset = async () => {
    if (confirmReset.trim().toUpperCase() !== 'RESET') {
      setErrorMsg('Type RESET in the confirmation box to proceed.');
      return;
    }
    setResetting(true);
    setErrorMsg(null);
    setActionResult(null);
    try {
      const res = await fetch(
        `${API_BASE_URL}/admin/reset?reset_chain=${hardResetEvm ? 'true' : 'false'}`,
        {
          method: 'POST',
          headers: buildAdminHeaders(),
        }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || 'System reset failed');

      setConfirmReset('');
      setActionResult({ type: 'reset', data: body });
      await Promise.all([loadBlockchain(), loadContracts()]);
      window.dispatchEvent(new CustomEvent('agrichain-data-reset'));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setResetting(false);
    }
  };

  const blocks = blockchainData?.blocks || [];
  const totalGasRecent = blocks.reduce((acc, b) => acc + Number(b.gasUsed || 0), 0);
  const stateMachine = contractsData?.stateMachine || {};
  const wallets = contractsData?.wallets || [];
  const contracts = contractsData?.contracts || {};
  const pauseStatus = contractsData?.pauseStatus || {};
  const executionFeed = contractsData?.executionFeed || [];

  return (
    <main className="min-w-0 flex-1 md:ml-64 w-full md:w-[calc(100%-16rem)] px-4 sm:px-6 lg:px-8 pb-24 md:pb-8 pt-4 sm:pt-6 space-y-6 animate-fade-in">
      {/* Top Evaluation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white rounded-3xl border border-[#E6E1D5] p-5 shadow-xs">
        <div>
          <span className="text-xs font-extrabold text-[#556B2F] uppercase tracking-wider flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5" /> Capstone Blockchain Inspection • Admin
          </span>
          <h1 className="text-2xl font-extrabold text-[#2D2620] mt-0.5">
            {activeTab === 'explorer' && 'Live Blockchain Explorer'}
            {activeTab === 'contracts' && 'Smart Contracts & Execution Visualizer'}
            {activeTab === 'seed-reset' && 'Sample Dataset Seeding & Full Reset'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'explorer', label: 'Blockchain Explorer', icon: Blocks },
            { id: 'contracts', label: 'Contracts & Visualizer', icon: FileCode2 },
            { id: 'seed-reset', label: 'Seed & Full Reset', icon: DatabaseZap },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab && onSelectTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#3D4E2A] text-white'
                    : 'bg-[#FAF7F0] text-[#2D2620] border border-[#E6E1D5] hover:bg-[#F4F5E6]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
          {errorMsg}
        </div>
      )}

      {/* ============================================================ */}
      {/* PAGE 1: LIVE BLOCKCHAIN EXPLORER                             */}
      {/* ============================================================ */}
      {activeTab === 'explorer' && (
        <div className="space-y-5">
          {/* Live RPC Telemetry Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 shadow-xs">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#666057] block">
                EVM Node Status
              </span>
              <span
                className={`text-lg font-extrabold mt-1 inline-flex items-center gap-1.5 ${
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
            </div>

            <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 shadow-xs">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#666057] block">
                Chain ID
              </span>
              <span className="text-2xl font-extrabold font-mono text-[#2D2620] mt-1 block">
                {blockchainData?.chainId ?? '—'}
              </span>
            </div>

            <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 shadow-xs">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#666057] block">
                Latest Mined Block
              </span>
              <span className="text-2xl font-extrabold font-mono text-[#3D4E2A] mt-1 block">
                #{blockchainData?.latestBlock ?? 0}
              </span>
            </div>

            <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#666057] block">
                  Recent Window Gas
                </span>
                <span className="text-xl font-extrabold font-mono text-[#2D2620] mt-1 block">
                  {totalGasRecent.toLocaleString('en-IN')}
                </span>
              </div>
              <button
                type="button"
                onClick={loadBlockchain}
                className="p-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] hover:bg-[#F4F5E6] cursor-pointer"
                title="Refresh Blocks"
              >
                <RefreshCw className={`w-4 h-4 text-[#3D4E2A] ${loadingExplorer ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Mined Blocks List */}
          <div className="space-y-3">
            {blocks.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E6E1D5] p-8 text-center text-xs text-[#666057]">
                {loadingExplorer ? 'Querying EVM node...' : 'No mined blocks found.'}
              </div>
            ) : (
              blocks.map((blk) => {
                const isExpanded = Boolean(expandedBlocks[blk.number]);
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
                        </div>
                        <div className="text-[11px] font-mono text-[#666057]">
                          Parent: {blk.parentHash?.slice(0, 14)}... • {blk.timestampIso}
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right text-xs font-mono">
                          <span className="font-bold text-[#2D2620] block">
                            {Number(blk.gasUsed || 0).toLocaleString('en-IN')} gas
                          </span>
                          <span className="text-[10px] text-[#666057]">
                            Limit: {Number(blk.gasLimit || 0).toLocaleString('en-IN')}
                          </span>
                        </div>
                        <div className="w-8 h-8 rounded-full bg-[#FAF7F0] border border-[#E6E1D5] flex items-center justify-center text-[#666057]">
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </div>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-[#E6E1D5] bg-[#FAF7F0]/50 space-y-3 text-xs">
                        {blk.transactions.length === 0 ? (
                          <p className="text-[#666057]">Genesis / empty block (0 transactions).</p>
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
                                </div>
                              </div>

                              <div className="font-mono text-[11px] text-[#666057] break-all">
                                TxHash: <strong className="text-[#2D2620]">{tx.txHash}</strong>
                              </div>

                              {tx.events && tx.events.length > 0 && (
                                <div className="space-y-1.5 pt-1">
                                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#666057] block">
                                    Decoded Solidity Events ({tx.events.length})
                                  </span>
                                  {tx.events.map((ev, eIdx) => (
                                    <div
                                      key={`${ev.event}-${eIdx}`}
                                      className="p-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] font-mono text-[11px] space-y-1"
                                    >
                                      <div className="font-extrabold text-[#3D4E2A]">{ev.event}</div>
                                      <div className="text-[#666057] break-all">
                                        {JSON.stringify(ev.args)}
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
      )}

      {/* ============================================================ */}
      {/* PAGE 2: SMART CONTRACTS & EXECUTION VISUALIZER               */}
      {/* ============================================================ */}
      {activeTab === 'contracts' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#666057]">
              Compiler: <strong>{contractsData?.compiler || 'solc 0.8.28'}</strong> • Network:{' '}
              <strong>{contractsData?.network || 'localhost'}</strong> (Chain ID{' '}
              {contractsData?.chainId ?? 31337})
            </p>
            <button
              type="button"
              onClick={loadContracts}
              className="px-3 py-1.5 rounded-xl bg-white border border-[#E6E1D5] text-xs font-bold text-[#2D2620] flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingContracts ? 'animate-spin' : ''}`} />
              <span>Sync State</span>
            </button>
          </div>

          {/* Deployed Contract Addresses & Circuit Breakers */}
          <div className="bg-white rounded-3xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
            <h2 className="text-base font-extrabold text-[#2D2620]">
              Deployed Solidity Contracts & Circuit Breakers
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {Object.entries(contracts).map(([name, addr]) => {
                const isPaused = Boolean(pauseStatus[name]);
                const canPause = Object.prototype.hasOwnProperty.call(pauseStatus, name);
                return (
                  <div
                    key={name}
                    className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-[#2D2620]">{name}</span>
                      {canPause && (
                        <span
                          className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${
                            isPaused
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-[#EBF3E8] text-[#1E4620] border-[#B7D7B2]'
                          }`}
                        >
                          {isPaused ? 'PAUSED' : 'ACTIVE'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 bg-white border border-[#E6E1D5] rounded-xl px-2.5 py-1.5 font-mono text-[11px] text-[#2D2620]">
                      <span className="truncate flex-1">{addr || 'Not deployed'}</span>
                      {addr && (
                        <button
                          type="button"
                          onClick={() => handleCopy(name, addr)}
                          className="text-[#666057] hover:text-[#2D2620] cursor-pointer"
                          title="Copy Address"
                        >
                          {copiedKey === name ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      )}
                    </div>

                    {canPause && (
                      <button
                        type="button"
                        disabled={pausingContract === name}
                        onClick={() => handleTogglePause(name, isPaused)}
                        className={`w-full py-1.5 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer border ${
                          isPaused
                            ? 'bg-[#3D4E2A] text-white border-[#3D4E2A]'
                            : 'bg-white text-[#B85C38] border-[#E6E1D5] hover:bg-red-50'
                        }`}
                      >
                        {isPaused ? <PlayCircle className="w-3.5 h-3.5" /> : <PauseCircle className="w-3.5 h-3.5" />}
                        <span>{isPaused ? 'Unpause Contract' : 'Pause Circuit Breaker'}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 5-Role On-Chain INR Wallets */}
          <div className="bg-white rounded-3xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
            <h2 className="text-base font-extrabold text-[#2D2620] flex items-center gap-2">
              <Wallet className="w-4 h-4 text-[#3D4E2A]" />
              <span>On-Chain Role INR Wallet Balances (INRWalletLedger)</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {wallets.map((w) => (
                <div
                  key={w.role}
                  className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] space-y-2 text-xs"
                >
                  <div className="font-extrabold text-[#2D2620]">{w.displayName}</div>
                  <div className="text-[10px] font-mono font-bold text-[#556B2F]">
                    {w.onchainRole}
                  </div>
                  <div className="text-lg font-extrabold font-mono text-[#3D4E2A]">
                    {formatInr(w.balancePaise)}
                  </div>
                  <div className="text-[10px] font-mono text-[#666057] truncate">{w.address}</div>
                  {w.role !== 'admin' && (
                    <button
                      type="button"
                      onClick={() => handleFundRole(w.role)}
                      className="w-full py-1.5 rounded-xl bg-white border border-[#E6E1D5] hover:bg-[#F4F5E6] font-bold text-[#2D2620] text-[11px] cursor-pointer"
                    >
                      + Fund ₹10,000
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Custody State-Machine Progression */}
          <div className="bg-white rounded-3xl border border-[#E6E1D5] p-5 shadow-xs space-y-3">
            <h2 className="text-base font-extrabold text-[#2D2620]">
              Batch Custody State-Machine Distribution
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-center">
              {[
                { key: 'REGISTERED', label: '1. REGISTERED' },
                { key: 'IN_TRANSIT', label: '2. IN_TRANSIT' },
                { key: 'IN_STORAGE', label: '3. IN_STORAGE' },
                { key: 'AT_RETAIL', label: '4. AT_RETAIL' },
                { key: 'SOLD', label: '5. SOLD' },
                { key: 'SPOILAGE_DEGRADED', label: 'SPOILED LOTS' },
              ].map((st) => (
                <div
                  key={st.key}
                  className="p-3.5 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5]"
                >
                  <span className="text-[10px] font-extrabold text-[#666057] block">
                    {st.label}
                  </span>
                  <span className="text-2xl font-extrabold font-mono text-[#3D4E2A] mt-1 block">
                    {stateMachine[st.key] ?? 0}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Execution Feed */}
          <div className="bg-white rounded-3xl border border-[#E6E1D5] p-5 shadow-xs space-y-3">
            <h2 className="text-base font-extrabold text-[#2D2620]">
              Smart Contract Execution Feed ({executionFeed.length})
            </h2>
            {executionFeed.length === 0 ? (
              <p className="text-xs text-[#666057]">No contract calls recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {executionFeed.slice(0, 15).map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3.5 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-extrabold text-[#3D4E2A]">
                          {ev.contract_name}.{ev.function_name}
                        </span>
                        {ev.batch_id && (
                          <span className="font-mono text-[11px] bg-white border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                            {ev.batch_id}
                          </span>
                        )}
                      </div>
                      <p className="text-[#2D2620]">{ev.remark}</p>
                    </div>
                    <div className="text-right font-mono text-[11px] text-[#666057]">
                      <div>Block #{ev.block_number ?? '—'}</div>
                      <div>{ev.tx_hash?.slice(0, 14)}...</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* PAGE 3: SAMPLE DATASET SEEDING & FULL RESET                  */}
      {/* ============================================================ */}
      {activeTab === 'seed-reset' && (
        <div className="space-y-5">
          {actionResult?.type === 'seed' && (
            <div
              data-testid="admin-seed-banner"
              className="p-4 rounded-2xl bg-[#EBF3E8] border border-[#B7D7B2] text-[#1E4620] text-xs space-y-2"
            >
              <div className="flex items-center justify-between gap-2 font-extrabold text-sm">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#3D4E2A]" />
                  {actionResult.data.message}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectTab && onSelectTab('explorer')}
                  className="px-3 py-1 rounded-xl bg-[#3D4E2A] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span>Inspect Blocks</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="font-mono text-[11px] flex flex-wrap gap-4">
                <span>Batches Mined: {actionResult.data.counts?.batches}</span>
                <span>Custody Events: {actionResult.data.counts?.custody_events}</span>
                <span>Wallet Settlements: {actionResult.data.counts?.wallet_transactions}</span>
                <span>Spoilage Reports: {actionResult.data.counts?.spoilage_reports}</span>
              </div>
            </div>
          )}

          {actionResult?.type === 'reset' && (
            <div
              data-testid="admin-reset-banner"
              className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#C2CBAD] text-[#2D2620] text-xs font-bold"
            >
              {actionResult.data.message}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Seed Card */}
            <div className="bg-white rounded-3xl border border-[#C2CBAD] p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-[#3D4E2A] text-white flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-[#2D2620]">
                    Seed Sample Dataset On-Chain
                  </h2>
                  <p className="text-xs text-[#666057]">
                    Executes real Solidity transactions (no raw SQL shortcuts)
                  </p>
                </div>
              </div>

              <p className="text-xs text-[#666057] leading-relaxed">
                Resets local database projections cleanly and mines 5 complete agricultural batches
                across `ProductRegistry`, `CustodyTransfer`, `INRWalletLedger` settlements,
                `SpoilageLogged` degradation, and `ColdChainMonitor` records so evaluators can
                immediately inspect real blocks in the Live Blockchain Explorer.
              </p>

              <div>
                <label className="block text-[11px] font-bold text-[#666057] mb-1">
                  Optional Production `X-Admin-Token` (required when `APP_ENV=production`)
                </label>
                <input
                  type="password"
                  value={adminToken}
                  onChange={(e) => setAdminToken(e.target.value)}
                  placeholder="Enter Render ADMIN_API_TOKEN (blank for local dev)"
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] text-xs font-mono text-[#2D2620]"
                />
              </div>

              <button
                type="button"
                disabled={seeding}
                data-testid="admin-seed-button"
                onClick={handleSeedOnChain}
                className="w-full py-3 rounded-xl bg-[#3D4E2A] hover:bg-[#2A371B] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                {seeding ? 'Mining On-Chain Sample Dataset...' : 'Seed Sample Dataset On-Chain'}
              </button>
            </div>

            {/* Reset Card */}
            <div className="bg-white rounded-3xl border border-red-200 p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-red-100 text-red-700 flex items-center justify-center">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-[#2D2620]">
                    Full System Reset
                  </h2>
                  <p className="text-xs text-[#666057]">
                    Clears SQLite read projection & optionally resets Hardhat EVM + redeploys contracts
                  </p>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-[#2D2620] bg-[#FAF7F0] p-3 rounded-xl border border-[#E6E1D5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hardResetEvm}
                  onChange={(e) => setHardResetEvm(e.target.checked)}
                />
                <span>Also run `hardhat_reset` & redeploy fresh Solidity contracts (Localhost :8545)</span>
              </label>

              <div>
                <label className="block text-[11px] font-bold text-[#666057] mb-1">
                  Type <strong>RESET</strong> to unlock destructive reset
                </label>
                <input
                  type="text"
                  value={confirmReset}
                  onChange={(e) => setConfirmReset(e.target.value)}
                  placeholder="Type RESET"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] text-xs font-mono font-bold text-[#2D2620]"
                />
              </div>

              <button
                type="button"
                disabled={resetting}
                data-testid="admin-reset-button"
                onClick={handleSystemReset}
                className="w-full py-3 rounded-xl bg-[#B85C38] hover:bg-[#9E4D1B] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                {resetting ? 'Resetting System...' : 'Execute Full Reset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
