import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  Wallet,
  IndianRupee,
  ArrowDownLeft,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Search,
  RefreshCw,
  FileCode2,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { PriceWaterfallCard } from '../components/PriceWaterfallCard';
import { formatInr } from '../utils/format';

export const TransactionsView = ({ onBack }) => {
  const [wallet, setWallet] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [eventFilter, setEventFilter] = useState('ALL');

  const fetchTransactions = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE_URL}/farmer/transactions`);
      if (!res.ok) throw new Error('Failed to load Farmer wallet transactions');
      const data = await res.json();
      setWallet(data.wallet || null);
      const txs = Array.isArray(data.transactions) ? data.transactions : [];
      setTransactions(txs);
      if (txs.length > 0 && expandedId === null) {
        setExpandedId(txs[0].id);
      }
    } catch (err) {
      setErrorMsg(err.message);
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

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (eventFilter !== 'ALL' && tx.eventType !== eventFilter) return false;
      if (!q) return true;
      return (
        String(tx.batchId || '').toLowerCase().includes(q) ||
        String(tx.cropName || '').toLowerCase().includes(q) ||
        String(tx.txHash || '').toLowerCase().includes(q) ||
        String(tx.remark || '').toLowerCase().includes(q)
      );
    });
  }, [transactions, searchQuery, eventFilter]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="w-9 h-9 rounded-full bg-[#FAF7F0] flex items-center justify-center text-[#3B3028] hover:bg-[#E6E1D5] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#2D2620]">
              Transactions & INR Wallet Ledger
            </h1>
            <p className="text-xs text-[#666057]">
              On-chain wallet settlements, smart contract receipts & downstream price trails
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchTransactions}
          className="px-3.5 py-2 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] hover:bg-[#F4F5E6] text-xs font-bold text-[#2D2620] flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Ledger</span>
        </button>
      </div>

      {/* INR Wallet Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#3D4E2A] text-white rounded-2xl p-5 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#D4DAC5]">
              Live INR Wallet Balance
            </span>
            <Wallet className="w-5 h-5 text-[#D4DAC5]" />
          </div>
          <div className="text-3xl font-extrabold font-mono mt-2">
            {wallet ? formatInr(wallet.balancePaise) : '₹ 0.00'}
          </div>
          <div className="text-[11px] font-mono text-[#D4DAC5] mt-2 truncate">
            {wallet?.address || 'On-chain Farmer Wallet'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#666057]">
              Cumulative INR Credited
            </span>
            <ArrowDownLeft className="w-5 h-5 text-[#556B2F]" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-[#2D2620] mt-2">
            {wallet ? formatInr(wallet.totalCreditedPaise) : '₹ 0.00'}
          </div>
          <div className="text-xs text-[#666057] mt-2">
            Settled upon custody handover to Logistics Manager
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#666057]">
              Downstream Spoilage Impact
            </span>
            <AlertTriangle className="w-5 h-5 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-amber-800 mt-2">
            {wallet ? formatInr(wallet.totalSpoilageImpactPaise) : '₹ 0.00'}
          </div>
          <div className="text-xs text-[#666057] mt-2">
            Cumulative downstream price deductions audited on-chain
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 shadow-xs flex flex-col sm:flex-row gap-3">
        <div className="flex-1 flex items-center gap-2 bg-[#FAF7F0] border border-[#E6E1D5] rounded-xl px-3 py-2.5">
          <Search className="w-4 h-4 text-[#666057]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by Batch ID, crop, remark, or txHash..."
            className="w-full text-xs text-[#2D2620] placeholder-[#8C8275] bg-transparent focus:outline-none"
          />
        </div>

        <select
          value={eventFilter}
          onChange={(e) => setEventFilter(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] text-xs font-bold text-[#2D2620] focus:outline-none focus:border-[#556B2F]"
        >
          <option value="ALL">All On-Chain Events ({transactions.length})</option>
          <option value="WALLET_SETTLED">Wallet Settlements Only</option>
          <option value="BATCH_REGISTERED">Batch Registrations</option>
          <option value="SPOILAGE_REPORTED">Spoilage Deductions</option>
        </select>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
          {errorMsg}
        </div>
      )}

      {/* Expandable Smart Contract Transaction Rows */}
      <div className="space-y-3">
        {loading && transactions.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E6E1D5] p-8 text-center text-xs text-[#666057]">
            Loading smart contract ledger...
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E6E1D5] p-8 text-center text-xs text-[#666057]">
            No smart contract transactions recorded yet. Dispatch a harvest batch in Orders to settle INR.
          </div>
        ) : (
          filteredTransactions.map((tx) => {
            const isExpanded = expandedId === tx.id;
            const isCredit = tx.direction === 'CREDIT';

            return (
              <div
                key={tx.id}
                data-testid={`tx-row-${tx.id}`}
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
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#F4F5E6] text-[#3D4E2A] border border-[#C2CBAD]">
                        {tx.eventType}
                      </span>
                      {tx.isSpoiled && (
                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                          Spoiled Downstream
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#666057]">
                      {tx.remark || `${tx.buyerRole || 'Buyer'} → ${tx.sellerRole || 'Farmer'}`} •{' '}
                      <span className="font-mono">{tx.occurredAt}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-center">
                    <div className="text-right">
                      <div
                        className={`text-base font-extrabold font-mono flex items-center gap-1 justify-end ${
                          isCredit ? 'text-[#1E7E34]' : 'text-[#2D2620]'
                        }`}
                      >
                        <IndianRupee className="w-3.5 h-3.5" />
                        <span>
                          {isCredit ? `+${formatInr(tx.amountPaise).replace('₹ ', '')}` : formatInr(tx.amountPaise).replace('₹ ', '')}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-[#666057]">
                        Block #{tx.blockNumber ?? '—'}
                      </span>
                    </div>

                    <div className="w-8 h-8 rounded-full bg-[#FAF7F0] border border-[#E6E1D5] flex items-center justify-center text-[#666057]">
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </div>
                  </div>
                </button>

                {isExpanded && (
                  <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-[#E6E1D5] bg-[#FAF7F0]/50 space-y-4">
                    {/* Smart Contract Receipt Metadata */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                      <div className="bg-white rounded-xl border border-[#E6E1D5] p-3">
                        <span className="text-[10px] font-bold uppercase text-[#666057] flex items-center gap-1">
                          <FileCode2 className="w-3 h-3 text-[#3D4E2A]" /> Contract / Method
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
                          Block & Gas Used
                        </span>
                        <span className="font-mono font-bold text-[#2D2620] block mt-1">
                          Block #{tx.blockNumber ?? '—'} •{' '}
                          {tx.gasUsed ? `${Number(tx.gasUsed).toLocaleString('en-IN')} gas` : '—'}
                        </span>
                      </div>

                      <div className="bg-white rounded-xl border border-[#E6E1D5] p-3">
                        <span className="text-[10px] font-bold uppercase text-[#666057] block">
                          Farmer Wallet Credit
                        </span>
                        <span className="font-mono font-bold text-[#1E7E34] block mt-1">
                          {isCredit ? `+${formatInr(tx.amountPaise)}` : 'Event Stamp'}
                          {tx.sellerBalanceAfterPaise !== null &&
                          tx.sellerBalanceAfterPaise !== undefined
                            ? ` (Bal: ${formatInr(tx.sellerBalanceAfterPaise)})`
                            : ''}
                        </span>
                      </div>
                    </div>

                    {/* Full Downstream Price Waterfall & Spoilage History */}
                    {tx.batchDetail?.priceTrail && (
                      <PriceWaterfallCard
                        priceTrail={tx.batchDetail.priceTrail}
                        spoilageReports={tx.batchDetail.spoilageReports || []}
                        compact
                      />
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
