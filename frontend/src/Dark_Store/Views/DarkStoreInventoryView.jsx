import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  Package,
  Truck,
  Tag,
  CheckCircle2,
  RefreshCw,
  IndianRupee,
  AlertTriangle,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { DarkStoreHeader } from '../components/DarkStoreHeader';
import { BatchDropdownSelector } from '../../Farmer/components/BatchDropdownSelector';
import { formatInr, getProduceImage, getStateStyle, getBatchIdValue, resolveCategoryImage } from '../../Farmer/utils/format';

export const DarkStoreInventoryView = ({ onBack, onOpenNotifications }) => {
  const [inbound, setInbound] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [walletBalancePaise, setWalletBalancePaise] = useState(null);
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [retailPriceByBatch, setRetailPriceByBatch] = useState({});
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [banner, setBanner] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [kpiRes, inRes, invRes] = await Promise.all([
        fetch(`${API_BASE_URL}/darkstore/kpis`),
        fetch(`${API_BASE_URL}/darkstore/inbound`),
        fetch(`${API_BASE_URL}/darkstore/inventory`),
      ]);
      const kpis = kpiRes.ok ? await kpiRes.json() : null;
      const inList = inRes.ok ? await inRes.json() : [];
      const invList = invRes.ok ? await invRes.json() : [];

      if (kpis) setWalletBalancePaise(kpis.walletBalancePaise ?? null);
      setInbound(Array.isArray(inList) ? inList : []);
      setInventory(Array.isArray(invList) ? invList : []);

      const combined = [
        ...(Array.isArray(inList) ? inList.map((x) => ({ ...x, currentState: 'IN_TRANSIT' })) : []),
        ...(Array.isArray(invList) ? invList : []),
      ];

      setSelectedBatchId((prev) => {
        if (prev && combined.some((b) => getBatchIdValue(b) === prev)) return prev;
        return combined[0] ? getBatchIdValue(combined[0]) : '';
      });

      setRetailPriceByBatch((prev) => {
        const next = { ...prev };
        for (const item of combined) {
          if (!next[item.batchId] && item.activePricePaise) {
            next[item.batchId] = ((Number(item.activePricePaise) * 1.15) / 100).toFixed(2);
          }
        }
        return next;
      });
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load Dark Store inventory');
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

  const combinedBatches = useMemo(
    () => [
      ...inbound.map((b) => ({ ...b, currentState: 'IN_TRANSIT' })),
      ...inventory,
    ],
    [inbound, inventory]
  );

  const selectedBatch = useMemo(
    () => combinedBatches.find((b) => b.batchId === selectedBatchId) || null,
    [combinedBatches, selectedBatchId]
  );

  const handleReceive = async (batchId, listForRetail) => {
    setActionLoading(true);
    setErrorMsg(null);
    setBanner(null);
    const askingStr = retailPriceByBatch[batchId];
    const askingPaise = askingStr ? Math.round(parseFloat(askingStr) * 100) : 0;

    try {
      const res = await fetch(`${API_BASE_URL}/darkstore/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          batch_id: batchId,
          price_paise: listForRetail && askingPaise > 0 ? askingPaise : 0,
          list_for_retail: Boolean(listForRetail),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || 'Dark Store intake failed');

      setBanner(
        listForRetail
          ? `Batch ${batchId} received and listed for Consumer retail at ${formatInr(
              body.active_price_paise
            )}.`
          : `Batch ${batchId} received into Dark Store storage (${formatInr(
              body.settled_paise
            )} settled to Logistics).`
      );
      await loadData();
      window.dispatchEvent(new CustomEvent('agrichain-data-updated'));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleListRetail = async (batchId) => {
    setActionLoading(true);
    setErrorMsg(null);
    setBanner(null);
    const askingStr = retailPriceByBatch[batchId];
    const askingPaise = askingStr ? Math.round(parseFloat(askingStr) * 100) : 0;

    try {
      const res = await fetch(`${API_BASE_URL}/darkstore/list-retail`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          batch_id: batchId,
          price_paise: askingPaise > 0 ? askingPaise : 0,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || 'Retail listing failed');

      setBanner(
        `Batch ${batchId} listed AT_RETAIL for Consumers at ${formatInr(body.active_price_paise)}.`
      );
      await loadData();
      window.dispatchEvent(new CustomEvent('agrichain-data-updated'));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <DarkStoreHeader
        title="Inventory & Retail Listing"
        subtitle="Receive shipments from Logistics Manager, manage storage bins & list Consumer retail prices"
        walletBalancePaise={walletBalancePaise}
        onOpenNotifications={onOpenNotifications}
      />

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
          {errorMsg}
        </div>
      )}

      {banner && (
        <div
          data-testid="darkstore-inventory-banner"
          className="p-3.5 rounded-2xl bg-[#EBF3E8] border border-[#B7D7B2] text-[#1E4620] text-xs font-bold flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-[#3D4E2A] flex-shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {/* Searchable Vertical Batch Selector */}
      <div className="bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {onBack && (
              <button
                onClick={onBack}
                className="w-8 h-8 rounded-full bg-[#FAF7F0] flex items-center justify-center text-[#3B3028] hover:bg-[#E6E1D5] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#666057]">
              Select Batch (Vertical Dropdown)
            </span>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="text-xs font-bold text-[#666057] hover:text-[#2D2620] flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <BatchDropdownSelector
          batches={combinedBatches}
          selectedBatchId={selectedBatchId}
          onSelect={(bId) => setSelectedBatchId(bId)}
          label=""
          emptyText="No inbound or stored Dark Store batches yet."
        />

        {/* Selected Batch Direct Action Card */}
        {selectedBatch && (
          <div className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-14 h-14 rounded-2xl bg-white border border-[#E6E1D5] p-1.5 flex items-center justify-center flex-shrink-0">
                <img
                  src={getProduceImage(selectedBatch)}
                  alt={selectedBatch.cropName}
                  onError={(e) => { e.currentTarget.src = resolveCategoryImage(selectedBatch.category); }}
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-extrabold text-[#2D2620] bg-white border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                    {selectedBatch.batchId}
                  </span>
                  <span className="text-sm font-extrabold text-[#2D2620]">
                    {selectedBatch.cropName}
                  </span>
                  <span
                    className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${
                      getStateStyle(selectedBatch.currentState).badgeClass
                    }`}
                  >
                    {selectedBatch.currentState}
                  </span>
                </div>
                <p className="text-xs text-[#666057]">
                  {selectedBatch.quantity} • Current Value:{' '}
                  <strong className="font-mono text-[#3D4E2A]">
                    {formatInr(selectedBatch.activePricePaise)}
                  </strong>
                  {selectedBatch.intakeAt && ` • Intake: ${selectedBatch.intakeAt}`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              {(selectedBatch.currentState === 'IN_TRANSIT' ||
                selectedBatch.currentState === 'IN_STORAGE') && (
                <div className="relative">
                  <IndianRupee className="w-3.5 h-3.5 text-[#666057] absolute left-3 top-2.5" />
                  <input
                    type="number"
                    step="any"
                    min="1"
                    value={retailPriceByBatch[selectedBatch.batchId] || ''}
                    onChange={(e) =>
                      setRetailPriceByBatch((prev) => ({
                        ...prev,
                        [selectedBatch.batchId]: e.target.value,
                      }))
                    }
                    placeholder="Retail Price ₹"
                    className="w-36 pl-8 pr-3 py-2 rounded-xl bg-white border border-[#E6E1D5] font-mono font-bold text-[#2D2620]"
                  />
                </div>
              )}

              {selectedBatch.currentState === 'IN_TRANSIT' && (
                <>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleReceive(selectedBatch.batchId, false)}
                    className="px-3.5 py-2 rounded-xl bg-white border border-[#E6E1D5] hover:bg-[#F4F5E6] font-bold text-[#2D2620] cursor-pointer disabled:opacity-60"
                  >
                    Receive to Storage
                  </button>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleReceive(selectedBatch.batchId, true)}
                    className="px-4 py-2 rounded-xl bg-[#3D4E2A] hover:bg-[#2A371B] text-white font-extrabold cursor-pointer disabled:opacity-60"
                  >
                    Receive & List Retail
                  </button>
                </>
              )}

              {selectedBatch.currentState === 'IN_STORAGE' && (
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => handleListRetail(selectedBatch.batchId)}
                  className="px-4 py-2 rounded-xl bg-[#3D4E2A] hover:bg-[#2A371B] text-white font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Tag className="w-3.5 h-3.5" />
                  <span>List for Consumer Retail</span>
                </button>
              )}

              {selectedBatch.currentState === 'AT_RETAIL' && (
                <span className="px-3 py-1.5 rounded-xl bg-[#EBF3E8] border border-[#B7D7B2] font-extrabold text-[#1E4620]">
                  Active on Consumer Marketplace
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Section 1: Incoming Deliveries */}
      <div className="bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs space-y-3">
        <h2 className="text-sm font-extrabold text-[#2D2620] flex items-center gap-2">
          <Truck className="w-4 h-4 text-[#B85C38]" />
          <span>Incoming Logistics Deliveries ({inbound.length})</span>
        </h2>

        {inbound.length === 0 ? (
          <p className="text-xs text-[#666057]">No IN_TRANSIT deliveries waiting for intake.</p>
        ) : (
          <div className="space-y-2.5">
            {inbound.map((item) => (
              <div
                key={item.batchId}
                className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-extrabold text-[#2D2620] bg-white border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                      {item.batchId}
                    </span>
                    <span className="text-sm font-extrabold text-[#2D2620]">{item.cropName}</span>
                    <span className="text-[11px] font-mono font-bold text-[#3D4E2A]">
                      Active: {formatInr(item.activePricePaise)}
                    </span>
                  </div>
                  <p className="text-[#666057]">
                    From Logistics Manager • {item.quantity} • Sensor: {item.temp}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleReceive(item.batchId, false)}
                    className="px-3.5 py-2 rounded-xl bg-white border border-[#E6E1D5] hover:bg-[#F4F5E6] font-bold text-[#2D2620] cursor-pointer"
                  >
                    Intake Storage
                  </button>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleReceive(item.batchId, true)}
                    className="px-3.5 py-2 rounded-xl bg-[#3D4E2A] hover:bg-[#2A371B] text-white font-extrabold cursor-pointer"
                  >
                    Intake & List Retail
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section 2: Store Storage & Retail Stock Table */}
      <div className="bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs space-y-3">
        <h2 className="text-sm font-extrabold text-[#2D2620] flex items-center gap-2">
          <Package className="w-4 h-4 text-[#3D4E2A]" />
          <span>Dark Store Stock & Retail Listings ({inventory.length})</span>
        </h2>

        {inventory.length === 0 ? (
          <p className="text-xs text-[#666057]">No stock currently in Dark Store bins.</p>
        ) : (
          <div className="space-y-2.5">
            {inventory.map((item) => {
              const stStyle = getStateStyle(item.currentState);
              return (
                <div
                  key={item.batchId}
                  onClick={() => setSelectedBatchId(item.batchId)}
                  className={`p-4 rounded-2xl border transition-colors cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs ${
                    selectedBatchId === item.batchId
                      ? 'bg-[#F4F5E6]/80 border-[#556B2F]'
                      : 'bg-[#FAF7F0]/60 border-[#E6E1D5] hover:bg-[#FAF7F0]'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[#666057]">{item.binId}</span>
                      <span className="font-mono font-extrabold text-[#2D2620] bg-white border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                        {item.batchId}
                      </span>
                      <span className="text-sm font-extrabold text-[#2D2620]">{item.cropName}</span>
                      <span
                        className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${stStyle.badgeClass}`}
                      >
                        {item.currentState}
                      </span>
                      {item.isSpoiled && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                          <AlertTriangle className="w-3 h-3" /> Marked Down
                        </span>
                      )}
                    </div>
                    <p className="text-[#666057]">
                      {item.quantity} • Intake: {item.intakeAt}
                      {item.temp ? ` • Temp: ${item.temp}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="text-right">
                      <span className="text-[10px] font-bold uppercase text-[#666057] block">
                        Current Price
                      </span>
                      <span className="text-sm font-extrabold font-mono text-[#3D4E2A]">
                        {formatInr(item.activePricePaise)}
                      </span>
                    </div>

                    {item.currentState === 'IN_STORAGE' && (
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleListRetail(item.batchId);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-[#3D4E2A] hover:bg-[#2A371B] text-white font-extrabold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Tag className="w-3.5 h-3.5" />
                        <span>List Retail</span>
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
