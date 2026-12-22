import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Search,
  RefreshCw,
  FileCode2,
  AlertTriangle,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { LogisticHeader } from '../components/LogisticHeader';
import { formatInr } from '../../Farmer/utils/format';

export const TransactionsView = ({ onOpenNotifications }) => {
  const [wallet, setWallet] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  const fetchTransactions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/logistics/transactions`);
      if (!res.ok) throw new Error('Failed to load Logistics wallet transactions');
      const data = await res.json();
      setWallet(data.wallet || null);
      const txs = Array.isArray(data.transactions) ? data.transactions : [];
      setTransactions(txs);
      if (txs.length > 0 && expandedId === null) {
        setExpandedId(txs[0].id);
      }
    } catch (_) {
      setTransactions([]);
    } finally {
      setLoading(false);
    }
  }, [expandedId]);

  useEffect(() => {
    fetchTransactions();
    const onUpdated = () => fetchTransactions();
    window.addEventListener('agrichain-data-updated', onUpdated);
    window.addEventListener('agrichain-data-reset', onUpdated);
    return () => {
      window.removeEventListener('agrichain-data-updated', onUpdated);
      window.removeEventListener('agrichain-data-reset', onUpdated);
    };
  }, [fetchTransactions]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return transactions;
    return transactions.filter(
      (tx) =>
        String(tx.batchId || '').toLowerCase().includes(q) ||
        String(tx.cropName || '').toLowerCase().includes(q) ||
        String(tx.txHash || '').toLowerCase().includes(q) ||
        String(tx.remark || '').toLowerCase().includes(q)
    );
  }, [transactions, searchQuery]);

  return (
    <div className="space-y-5 animate-fade-in">
      <LogisticHeader
        title="Transactions & INR Wallet"
        subtitle="Farm-gate purchase payouts, Dark Store handoff credits & spoilage deductions"
        walletBalancePaise={wallet?.balancePaise}
        onOpenNotifications={onOpenNotifications}
      />

      {/* Financial Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#354424] text-white rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#D4DAC5]">
            <span>Live INR Wallet Balance</span>
            <Wallet className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold font-mono mt-2">
            {wallet ? formatInr(wallet.balancePaise) : '₹ 0.00'}
          </div>
          <div className="text-[11px] font-mono text-[#D4DAC5] mt-2 truncate">
            {wallet?.address || 'LOGISTICS_ROLE'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#666057]">
            <span>Paid to Farmer (Debits)</span>
            <ArrowUpRight className="w-4 h-4 text-[#B85C38]" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-[#2D2620] mt-2">
            {wallet ? formatInr(wallet.totalDebitedPaise) : '₹ 0.00'}
          </div>
          <div className="text-xs text-[#666057] mt-2">
            Debited automatically when receiving custody from Farmer
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#666057]">
            <span>Dark Store Settlements (Credits)</span>
            <ArrowDownLeft className="w-4 h-4 text-[#1E7E34]" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-[#1E7E34] mt-2">
            {wallet ? formatInr(wallet.totalCreditedPaise) : '₹ 0.00'}
          </div>
          <div className="text-xs text-[#666057] mt-2">
            Credited automatically on Dark Store Manager delivery
          </div>
        </div>
      </div>

      {/* Search & Refresh */}
      <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 shadow-xs flex items-center gap-3">
        <div className="flex-1 flex items-center gap-2 bg-[#FAF7F0] border border-[#E6E1D5] rounded-xl px-3 py-2.5">
          <Search className="w-4 h-4 text-[#666057]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Batch ID, crop, remark, or txHash..."
            className="w-full text-xs text-[#2D2620] bg-transparent focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={fetchTransactions}
          className="px-3.5 py-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] hover:bg-[#F4F5E6] text-xs font-bold text-[#2D2620] flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Expandable Logistics-Scoped Ledger Rows */}
      <div className="space-y-3">
        {loading && transactions.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E6E1D5] p-8 text-center text-xs text-[#666057]">
            Loading Logistics settlements...
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E6E1D5] p-8 text-center text-xs text-[#666057]">
            No transactions recorded yet.
          </div>
        ) : (
          filtered.map((tx) => {
            const isExpanded = expandedId === tx.id;
            const isCredit = tx.direction === 'CREDIT';
            const isDebit = tx.direction === 'DEBIT';
            const trail = tx.batchDetail?.priceTrail;
            const spoiles = tx.batchDetail?.spoilageReports || [];

            return (
              <div
                key={tx.id}
                className="bg-white rounded-2xl border border-[#E6E1D5] shadow-xs overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : tx.id)}
                  className="w-full p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-[#FAF7F0]/70 transition-colors cursor-pointer"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-[#2D2620] bg-[#FAF7F0] border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                        {tx.batchId}
                      </span>
                      <span className="text-sm font-extrabold text-[#2D2620]">{tx.cropName}</span>
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#F4F5E6] text-[#354424] border border-[#C2CBAD]">
                        {tx.eventType}
                      </span>
                    </div>
                    <p className="text-xs text-[#666057]">
                      {tx.remark} • <span className="font-mono">{tx.occurredAt}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-center">
                    <div className="text-right">
                      <span
                        className={`text-base font-extrabold font-mono ${
                          isCredit
                            ? 'text-[#1E7E34]'
                            : isDebit
                            ? 'text-[#B85C38]'
                            : 'text-[#2D2620]'
                        }`}
                      >
                        {isCredit ? '+' : isDebit ? '-' : ''}
                        {formatInr(tx.amountPaise)}
                      </span>
                      <span className="block text-[10px] font-mono text-[#666057]">
                        Block #{tx.blockNumber ?? '—'}
                      </span>
                    </div>
                    <div className="w-8 h-8 rounded-full bg-[#FAF7F0] border border-[#E6E1D5] flex items-center justify-center text-[#666057]">
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </div>
                  </div>
                </button>

                {isExpanded && (
                  <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-[#E6E1D5] bg-[#FAF7F0]/60 space-y-4 text-xs">
                    {/* Receipt Metadata */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <div className="bg-white rounded-xl border border-[#E6E1D5] p-3">
                        <span className="text-[10px] font-bold uppercase text-[#666057] flex items-center gap-1">
                          <FileCode2 className="w-3 h-3 text-[#354424]" /> Contract / Method
                        </span>
                        <span className="font-mono font-bold text-[#2D2620] block mt-1">
                          {tx.contractName || 'CustodyTransfer'}.{tx.functionName || 'transferCustody'}
                        </span>
                      </div>

                      <div className="bg-white rounded-xl border border-[#E6E1D5] p-3">
                        <span className="text-[10px] font-bold uppercase text-[#666057] block">
                          Transaction Hash
                        </span>
                        <span className="font-mono font-bold text-[#2D2620] block mt-1 break-all text-[11px]">
                          {tx.txHash}
                        </span>
                      </div>

                      <div className="bg-white rounded-xl border border-[#E6E1D5] p-3">
                        <span className="text-[10px] font-bold uppercase text-[#666057] block">
                          Block & Gas
                        </span>
                        <span className="font-mono font-bold text-[#2D2620] block mt-1">
                          Block #{tx.blockNumber ?? '—'} •{' '}
                          {tx.gasUsed ? `${Number(tx.gasUsed).toLocaleString('en-IN')} gas` : '—'}
                        </span>
                      </div>

                      <div className="bg-white rounded-xl border border-[#E6E1D5] p-3">
                        <span className="text-[10px] font-bold uppercase text-[#666057] block">
                          Logistics Stage Economics
                        </span>
                        <div className="font-mono font-bold text-[#2D2620] mt-1">
                          Paid Farmer: {trail ? formatInr(trail.farmerPricePaise) : '—'}
                        </div>
                        <div className="font-mono text-[11px] text-[#354424]">
                          Dark Store Handoff:{' '}
                          {trail?.logisticsPricePaise ? formatInr(trail.logisticsPricePaise) : 'Pending'}
                          {trail?.logisticsMarginPaise !== null && trail?.logisticsMarginPaise !== undefined
                            ? ` (Net Margin: ${formatInr(trail.logisticsMarginPaise)})`
                            : ''}
                        </div>
                      </div>
                    </div>

                    {/* Spoilage Deductions on This Batch */}
                    {spoiles.length > 0 && (
                      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1.5">
                        <div className="font-extrabold text-amber-900 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Spoilage Markdown Impact (-{formatInr(trail?.totalSpoilageDeductionPaise ?? 0)})</span>
                        </div>
                        {spoiles.map((s, i) => (
                          <div key={i} className="text-[#2D2620] flex flex-wrap justify-between gap-2">
                            <span>
                              {s.reporterRole}: “{s.remark}”
                            </span>
                            <span className="font-mono text-red-700 font-bold">
                              {formatInr(s.priceBeforePaise)} → {formatInr(s.priceAfterPaise)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Custody Timestamps (Farmer -> Logistics -> Dark Store) */}
                    {Array.isArray(tx.batchDetail?.steps) && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {tx.batchDetail.steps
                          .filter((st) => ['REGISTERED', 'IN_TRANSIT', 'IN_STORAGE'].includes(st.state))
                          .map((st, idx) => (
                            <div
                              key={idx}
                              className="bg-white rounded-xl border border-[#E6E1D5] p-2.5 flex flex-col gap-0.5"
                            >
                              <span className="font-bold text-[#2D2620]">{st.name}</span>
                              <span className="font-mono text-[11px] text-[#666057]">
                                {st.timestamp}
                              </span>
                            </div>
                          ))}
                      </div>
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
