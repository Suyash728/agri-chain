import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  Truck,
  CheckCircle2,
  ClipboardList,
  Plus,
  RefreshCw,
  AlertTriangle,
  IndianRupee,
  ExternalLink,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { BatchDropdownSelector } from '../components/BatchDropdownSelector';
import { HarvestBatchForm } from '../components/HarvestBatchForm';
import { formatInr, getStateStyle } from '../utils/format';

export const OrdersView = ({ onBack, onSelectOrder }) => {
  const [orders, setOrders] = useState([]);
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [confirmingId, setConfirmingId] = useState(null);
  const [settlementNotice, setSettlementNotice] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [ordRes, walRes] = await Promise.all([
        fetch(`${API_BASE_URL}/farmer/orders`),
        fetch(`${API_BASE_URL}/farmer/wallet`),
      ]);
      const ordData = ordRes.ok ? await ordRes.json() : [];
      const walData = walRes.ok ? await walRes.json() : null;

      if (Array.isArray(ordData)) {
        setOrders(ordData);
        setSelectedBatchId((prev) => {
          if (prev && ordData.some((o) => o.batchId === prev)) return prev;
          return ordData[0]?.batchId || '';
        });
      }
      if (walData && walData.wallet) {
        setWallet(walData.wallet);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load Farmer orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const onUpdated = () => loadData();
    window.addEventListener('agrichain-data-updated', onUpdated);
    window.addEventListener('agrichain-data-reset', onUpdated);
    return () => {
      window.removeEventListener('agrichain-data-updated', onUpdated);
      window.removeEventListener('agrichain-data-reset', onUpdated);
    };
  }, [loadData]);

  const handleDispatch = async (batchId) => {
    setConfirmingId(batchId);
    setErrorMsg(null);
    setSettlementNotice(null);
    try {
      const res = await fetch(`${API_BASE_URL}/farmer/orders/${encodeURIComponent(batchId)}/confirm`, {
        method: 'POST',
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.detail || 'On-chain dispatch settlement failed');
      }

      setSettlementNotice({
        batchId: body.batch_id || batchId,
        settledPaise: body.settled_paise ?? 0,
        txHash: body.tx_hash,
        blockNumber: body.block_number,
        sellerBalanceAfterPaise: body.seller_balance_after_paise,
      });

      await loadData();
      window.dispatchEvent(new CustomEvent('agrichain-data-updated'));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setConfirmingId(null);
    }
  };

  const visibleOrders = useMemo(() => {
    return orders.filter((o) => {
      if (stateFilter !== 'ALL' && o.currentState !== stateFilter) return false;
      return true;
    });
  }, [orders, stateFilter]);

  const highlightedOrder = useMemo(
    () => orders.find((o) => o.batchId === selectedBatchId) || null,
    [orders, selectedBatchId]
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-4 sm:p-5 rounded-2xl border border-[#E6E1D5] shadow-xs">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="w-9 h-9 rounded-full bg-[#FAF7F0] flex items-center justify-center text-[#3B3028] hover:bg-[#E6E1D5] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#2D2620]">Orders</h1>
            <p className="text-xs text-[#666057]">
              Register harvest batches and settle dispatch handovers with Logistics Manager
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="px-3.5 py-2 rounded-xl bg-[#F4F5E6] border border-[#C2CBAD] flex items-center gap-2 text-xs">
            <IndianRupee className="w-3.5 h-3.5 text-[#3D4E2A]" />
            <span className="font-bold text-[#666057]">INR Wallet:</span>
            <span className="font-extrabold font-mono text-[#2E3A1F]">
              {wallet ? formatInr(wallet.balancePaise) : '—'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="px-4 py-2 rounded-xl bg-[#3D4E2A] hover:bg-[#2A371B] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{showCreateForm ? 'Close Form' : 'New Harvest Batch'}</span>
          </button>
        </div>
      </div>

      {/* Inline Harvest Registration Form */}
      {showCreateForm && (
        <div className="bg-white rounded-2xl border border-[#C2CBAD] p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#2D2620]">
              Create New Harvest Batch (On-Chain ProductRegistry)
            </h2>
            <span className="text-[11px] font-bold text-[#556B2F]">Initial State: REGISTERED</span>
          </div>
          <HarvestBatchForm
            compact
            onSuccess={(created) => {
              if (created?.batch_id) setSelectedBatchId(created.batch_id);
              loadData();
            }}
          />
        </div>
      )}

      {/* Feedback banners */}
      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
          {errorMsg}
        </div>
      )}

      {settlementNotice && (
        <div
          data-testid="settlement-banner"
          className="p-4 rounded-2xl bg-[#EBF3E8] border border-[#B7D7B2] text-[#1E4620] text-xs space-y-1 shadow-xs"
        >
          <div className="flex items-center gap-2 font-extrabold text-sm">
            <CheckCircle2 className="w-4 h-4 text-[#3D4E2A]" />
            <span>
              Custody dispatched to Logistics Manager — {formatInr(settlementNotice.settledPaise)}{' '}
              credited to Farmer INR Wallet
            </span>
          </div>
          <div className="font-mono text-[11px] text-[#354424] flex flex-wrap gap-x-4 gap-y-1">
            <span>Batch: {settlementNotice.batchId}</span>
            {settlementNotice.blockNumber && <span>Block #{settlementNotice.blockNumber}</span>}
            {settlementNotice.txHash && <span>Tx: {settlementNotice.txHash.slice(0, 18)}...</span>}
            {settlementNotice.sellerBalanceAfterPaise !== undefined && (
              <span>New Balance: {formatInr(settlementNotice.sellerBalanceAfterPaise)}</span>
            )}
          </div>
        </div>
      )}

      {/* Vertical Batch Dropdown + Stage Filter */}
      <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 sm:p-5 shadow-xs space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-8">
            <BatchDropdownSelector
              batches={orders}
              selectedBatchId={selectedBatchId}
              onSelect={(bId) => setSelectedBatchId(bId)}
              label="Quick Select Batch"
            />
          </div>

          <div className="lg:col-span-4">
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#666057] mb-1.5">
              Filter by Lifecycle State
            </label>
            <select
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              className="w-full px-3.5 py-3 rounded-xl bg-white border border-[#E6E1D5] text-xs font-bold text-[#2D2620] focus:outline-none focus:border-[#556B2F]"
            >
              <option value="ALL">All States ({orders.length})</option>
              <option value="REGISTERED">REGISTERED (Ready to Dispatch)</option>
              <option value="IN_TRANSIT">IN_TRANSIT</option>
              <option value="IN_STORAGE">IN_STORAGE</option>
              <option value="AT_RETAIL">AT_RETAIL</option>
              <option value="SOLD">SOLD</option>
            </select>
          </div>
        </div>

        {/* Highlighted Selected Batch Quick Action Strip */}
        {highlightedOrder && (
          <div className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-extrabold text-[#2D2620]">
                  {highlightedOrder.batchId}
                </span>
                <span className="text-sm font-extrabold text-[#3D4E2A]">
                  {highlightedOrder.cropName}
                </span>
                <span
                  className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${
                    getStateStyle(highlightedOrder.currentState).badgeClass
                  }`}
                >
                  {highlightedOrder.currentState}
                </span>
              </div>
              <p className="text-xs text-[#666057]">
                {highlightedOrder.items} • Asking Price:{' '}
                <strong className="font-mono text-[#2D2620]">
                  {formatInr(highlightedOrder.farmerBasePricePaise)}
                </strong>
                {highlightedOrder.isSpoiled && (
                  <span className="text-amber-700 font-bold ml-2">
                    (Spoilage Deduction: -{formatInr(highlightedOrder.totalSpoilageDeductionPaise)})
                  </span>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {onSelectOrder && (
                <button
                  type="button"
                  onClick={() => onSelectOrder(highlightedOrder)}
                  className="px-3.5 py-2 rounded-xl bg-white border border-[#E6E1D5] hover:bg-[#F4F5E6] text-xs font-bold text-[#2D2620] flex items-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#3D4E2A]" />
                  <span>Waterfall & QR</span>
                </button>
              )}

              {highlightedOrder.currentState === 'REGISTERED' && (
                <button
                  type="button"
                  disabled={confirmingId === highlightedOrder.batchId}
                  onClick={() => handleDispatch(highlightedOrder.batchId)}
                  className="px-4 py-2 rounded-xl bg-[#3D4E2A] hover:bg-[#2A371B] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-60"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>
                    {confirmingId === highlightedOrder.batchId
                      ? 'Settling On-Chain...'
                      : 'Dispatch to Logistics'}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Orders List */}
      <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-[#2D2620] flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#3D4E2A]" />
            <span>Harvest Batches & Dispatch Ledger ({visibleOrders.length})</span>
          </h2>
          <button
            type="button"
            onClick={loadData}
            className="text-xs font-bold text-[#666057] hover:text-[#2D2620] flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {loading && orders.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#666057]">Loading orders...</div>
        ) : visibleOrders.length === 0 ? (
          <div className="p-8 text-center rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] space-y-2">
            <p className="text-sm font-bold text-[#2D2620]">No batches match this filter</p>
            <p className="text-xs text-[#666057]">
              Create a harvest batch above or switch the state filter to inspect active custody rows.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {visibleOrders.map((ord) => {
              const stateStyle = getStateStyle(ord.currentState);
              const isSelected = ord.batchId === selectedBatchId;
              const isConfirming = confirmingId === ord.batchId;

              return (
                <div
                  key={ord.batchId}
                  onClick={() => setSelectedBatchId(ord.batchId)}
                  className={`p-4 rounded-2xl border transition-colors cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                    isSelected
                      ? 'bg-[#F4F5E6]/70 border-[#556B2F]'
                      : 'bg-[#FAF7F0]/60 border-[#E6E1D5] hover:bg-[#FAF7F0]'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-[#2D2620] bg-white border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                        {ord.batchId}
                      </span>
                      <span className="text-sm font-extrabold text-[#2D2620]">{ord.cropName}</span>
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${stateStyle.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${stateStyle.dotClass}`} />
                        {stateStyle.label}
                      </span>
                      {ord.isSpoiled && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                          <AlertTriangle className="w-3 h-3" />
                          -{formatInr(ord.totalSpoilageDeductionPaise)}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-[#666057] flex flex-wrap gap-x-4 gap-y-1">
                      <span>Weight: {Number(ord.quantityKg || 0).toLocaleString('en-IN')} kg</span>
                      <span>Harvest: {ord.harvestDate || ord.date}</span>
                      <span>Handover Counterparty: {ord.buyer || 'Logistics Manager'}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 md:justify-end">
                    <div className="text-left md:text-right">
                      <span className="text-[10px] font-bold uppercase text-[#666057] block">
                        Farmer Price / Active Value
                      </span>
                      <span className="text-sm font-extrabold font-mono text-[#3D4E2A]">
                        {formatInr(ord.farmerBasePricePaise)}
                      </span>
                      {ord.activePricePaise !== ord.farmerBasePricePaise && (
                        <span className="text-[11px] font-mono text-[#666057] block">
                          Active: {formatInr(ord.activePricePaise)}
                        </span>
                      )}
                    </div>

                    {ord.currentState === 'REGISTERED' ? (
                      <button
                        type="button"
                        disabled={isConfirming}
                        data-dispatch-batch={ord.batchId}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDispatch(ord.batchId);
                        }}
                        className="px-4 py-2.5 rounded-xl bg-[#3D4E2A] hover:bg-[#2A371B] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>{isConfirming ? 'Settling...' : 'Dispatch to Logistics'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onSelectOrder) onSelectOrder(ord);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-white border border-[#E6E1D5] hover:bg-[#F4F5E6] text-xs font-bold text-[#2D2620] cursor-pointer"
                      >
                        Inspect Waterfall
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
