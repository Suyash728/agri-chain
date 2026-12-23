import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  RefreshCw,
  Clock,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { DarkStoreHeader } from '../components/DarkStoreHeader';
import {
  CATEGORY_META,
  formatInr,
  getProduceImage,
  getStateStyle,
  resolveCategoryImage,
} from '../../Farmer/utils/format';

function formatCountdown(hours) {
  if (hours === null || hours === undefined) return '—';
  const h = Number(hours);
  if (h <= 0) return 'Expired';
  const days = Math.floor(h / 24);
  const remHours = (h % 24).toFixed(1);
  return days > 0 ? `${days}d ${remHours}h left` : `${remHours}h left`;
}

export const DarkStoreDashboardView = ({ onSelectTab, onOpenNotifications }) => {
  const [kpis, setKpis] = useState(null);
  const [inbound, setInbound] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [expiryData, setExpiryData] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [receivingId, setReceivingId] = useState(null);
  const [notice, setNotice] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [kpiRes, inRes, invRes, expRes] = await Promise.all([
        fetch(`${API_BASE_URL}/darkstore/kpis`),
        fetch(`${API_BASE_URL}/darkstore/inbound`),
        fetch(`${API_BASE_URL}/darkstore/inventory`),
        fetch(`${API_BASE_URL}/darkstore/expiry-alerts`),
      ]);
      if (kpiRes.ok) setKpis(await kpiRes.json());
      if (inRes.ok) setInbound(await inRes.json());
      if (invRes.ok) setInventory(await invRes.json());
      if (expRes.ok) setExpiryData(await expRes.json());
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load Dark Store dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    const onUpdated = () => loadDashboard();
    window.addEventListener('agrichain-data-updated', onUpdated);
    window.addEventListener('agrichain-data-reset', onUpdated);
    return () => {
      window.removeEventListener('agrichain-data-updated', onUpdated);
      window.removeEventListener('agrichain-data-reset', onUpdated);
    };
  }, [loadDashboard]);

  const handleQuickReceive = async (batchId) => {
    setReceivingId(batchId);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch(`${API_BASE_URL}/darkstore/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batch_id: batchId, list_for_retail: false }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || 'Inbound intake failed');

      setNotice(
        `Received ${batchId} into Dark Store storage (${formatInr(body.settled_paise)} settled to Logistics Manager).`
      );
      await loadDashboard();
      window.dispatchEvent(new CustomEvent('agrichain-data-updated'));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setReceivingId(null);
    }
  };

  const alerts = expiryData?.alerts || [];

  const categoryBreakdown = useMemo(() => {
    const grouped = {};
    for (const meta of CATEGORY_META) {
      grouped[meta.id] = { ...meta, count: 0, totalKg: 0 };
    }
    for (const item of [...inbound, ...inventory]) {
      const cid = String(item.category || 'vegetables').toLowerCase();
      const target = grouped[cid] || grouped.vegetables;
      target.count += 1;
      target.totalKg += Number(item.quantityKg || 0);
    }
    return Object.values(grouped);
  }, [inbound, inventory]);

  const filteredInventory = useMemo(() => {
    if (selectedCategory === 'all') return inventory;
    return inventory.filter(
      (item) => String(item.category || '').toLowerCase() === selectedCategory
    );
  }, [inventory, selectedCategory]);

  return (
    <div className="space-y-6 animate-fade-in">
      <DarkStoreHeader
        title="Dark Store Overview"
        subtitle="Single-entity Dark Store Manager • Incoming Logistics intake, expiry control & retail stock"
        walletBalancePaise={kpis?.walletBalancePaise}
        onOpenNotifications={onOpenNotifications}
      />

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
          {errorMsg}
        </div>
      )}

      {notice && (
        <div
          data-testid="darkstore-dashboard-notice"
          className="p-3.5 rounded-2xl bg-[#EBF3E8] border border-[#B7D7B2] text-[#1E4620] text-xs font-bold flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-[#3D4E2A] flex-shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* 4 Illustrated KPI Cards (Farmer-style pastel cards + PNG artwork) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onSelectTab('transactions')}
          style={{ backgroundColor: '#F4EEF8' }}
          className="text-left rounded-2xl p-4 sm:p-5 border border-[#E4D7EC] flex items-center justify-between hover:shadow-md transition-all cursor-pointer"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-[#3B3028] block mb-1">INR Wallet Balance</span>
            <div className="text-xl sm:text-2xl font-extrabold font-mono text-[#2D2620] tracking-tight truncate">
              {kpis ? formatInr(kpis.walletBalancePaise) : '₹ 0.00'}
            </div>
            <span className="text-[11px] font-bold text-[#7C3AED] mt-0.5 block truncate">
              Sales: {kpis ? formatInr(kpis.totalCreditedPaise ?? 0) : '₹ 0.00'}
            </span>
          </div>
          <div className="w-14 h-14 sm:w-16 sm:h-16 flex-shrink-0 pl-2 flex items-center justify-center">
            <img src="/images/coins_kpi.png" alt="INR Wallet" className="w-full h-full object-contain" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('inventory')}
          style={{ backgroundColor: '#FDF3E7' }}
          className="text-left rounded-2xl p-4 sm:p-5 border border-[#F4E2CF] flex items-center justify-between hover:shadow-md transition-all cursor-pointer"
        >
          <div>
            <span className="text-xs font-semibold text-[#3B3028] block mb-1">Incoming Transit</span>
            <div className="text-2xl sm:text-3xl font-extrabold text-[#2D2620] tracking-tight">
              {kpis?.incomingCount ?? inbound.length}
            </div>
            <span className="text-[11px] font-bold text-[#B85C38] mt-0.5 block">
              Awaiting store intake
            </span>
          </div>
          <div className="w-14 h-14 sm:w-16 sm:h-16 flex-shrink-0 pl-2 flex items-center justify-center">
            <img src="/images/truck_kpi.png" alt="Incoming Transit" className="w-full h-full object-contain" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('inventory')}
          style={{ backgroundColor: '#F4F5E6' }}
          className="text-left rounded-2xl p-4 sm:p-5 border border-[#E2E5D4] flex items-center justify-between hover:shadow-md transition-all cursor-pointer"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-[#3B3028] block mb-1">Store & Retail SKUs</span>
            <div className="text-2xl sm:text-3xl font-extrabold text-[#2D2620] tracking-tight">
              {kpis?.totalProducts ?? inventory.length}
            </div>
            <span className="text-[11px] font-bold text-[#556B2F] mt-0.5 block font-mono truncate">
              {kpis?.storageWeightKg ? `${kpis.storageWeightKg} kg • ` : ''}{kpis?.inventoryValue || '₹ 0.00'}
            </span>
          </div>
          <div className="w-14 h-14 sm:w-16 sm:h-16 flex-shrink-0 pl-2 flex items-center justify-center">
            <img src="/images/warehouse_3d.png" alt="Dark Store Inventory" className="w-full h-full object-contain" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('expiry-alerts')}
          style={{ backgroundColor: '#EBF3FA' }}
          className="text-left rounded-2xl p-4 sm:p-5 border border-[#D6E3F2] flex items-center justify-between hover:shadow-md transition-all cursor-pointer"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-[#3B3028] block mb-1">Expiry & Retail Watch</span>
            <div className="text-2xl sm:text-3xl font-extrabold text-[#2D2620] tracking-tight">
              {kpis?.expiryAlerts ?? 0}
            </div>
            <span className="text-[11px] font-bold text-[#2B6CB0] mt-0.5 block truncate">
              {kpis?.retailListedCount ?? 0} at retail • {kpis?.soldCount ?? 0} sold
            </span>
          </div>
          <div className="w-14 h-14 sm:w-16 sm:h-16 flex-shrink-0 pl-2 flex items-center justify-center">
            <img src="/images/clock_kpi.png" alt="Expiry Alerts" className="w-full h-full object-contain" />
          </div>
        </button>
      </div>

      {/* Illustrated Dark Store Category Mix (Matches Farmer's CropOverview) */}
      <div className="bg-white border border-[#E6E1D5] rounded-2xl p-4 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-extrabold text-[#2D2620]">
              Store & Inbound Category Mix
            </h2>
            <p className="text-xs text-[#666057]">
              Live agricultural categories in Dark Store storage & retail listings
            </p>
          </div>
          {selectedCategory !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className="px-3 py-1.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] text-xs font-extrabold text-[#3D4E2A] hover:bg-[#F4F5E6] cursor-pointer"
            >
              Show All ({inventory.length})
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {categoryBreakdown.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory((cur) => (cur === cat.id ? 'all' : cat.id))}
                className={`rounded-2xl p-3.5 border text-center flex flex-col items-center transition-all cursor-pointer group ${
                  active
                    ? 'bg-[#F4F5E6] border-[#3D4E2A] shadow-sm'
                    : 'bg-[#FAF7F0] border-[#E8E2D5] hover:border-[#7A8B52]'
                }`}
              >
                <div className="w-14 h-14 rounded-2xl bg-white p-1.5 border border-[#E6E1D5] shadow-2xs mb-2 flex items-center justify-center group-hover:scale-105 transition-transform">
                  <img
                    src={cat.image}
                    alt={cat.name}
                    className="w-full h-full object-contain"
                  />
                </div>
                <span className="text-xs font-extrabold text-[#2D2620] leading-tight">
                  {cat.name}
                </span>
                <span className="text-[11px] font-bold text-[#556B2F] mt-0.5">
                  {cat.count} {cat.count === 1 ? 'SKU' : 'SKUs'} • {Math.round(cat.totalKg)} kg
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Two-Column Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Incoming Deliveries from Logistics */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-extrabold text-[#2D2620]">
                Incoming from Logistics Manager
              </h2>
              <p className="text-xs text-[#666057]">
                Accept IN_TRANSIT batches into storage & settle Logistics wallet
              </p>
            </div>
            <button
              type="button"
              onClick={loadDashboard}
              className="p-2 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] hover:bg-[#F4F5E6] cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#666057] ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {inbound.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] text-center text-xs text-[#666057]">
              No incoming transit shipments awaiting intake.
            </div>
          ) : (
            <div className="space-y-2.5">
              {inbound.map((item) => (
                <div
                  key={item.batchId}
                  className="p-3.5 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-white border border-[#E6E1D5] p-1.5 flex items-center justify-center flex-shrink-0">
                      <img
                        src={getProduceImage(item)}
                        alt={item.cropName}
                        onError={(e) => { e.currentTarget.src = resolveCategoryImage(item.category); }}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="space-y-0.5 text-xs min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-extrabold text-[#2D2620] bg-white border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                          {item.batchId}
                        </span>
                        <span className="font-extrabold text-[#2D2620] truncate">{item.cropName}</span>
                      </div>
                      <div className="text-[#666057]">
                        {item.quantity} • Settlement:{' '}
                        <strong className="font-mono text-[#3D4E2A]">
                          {formatInr(item.activePricePaise)}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={receivingId === item.batchId}
                    onClick={() => handleQuickReceive(item.batchId)}
                    className="px-3.5 py-2 rounded-xl bg-[#3D4E2A] hover:bg-[#2A371B] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    {receivingId === item.batchId ? 'Settling...' : 'Receive into Storage'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Expiry Alerts Preview */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-extrabold text-[#2D2620]">
                Expiry Alerts & Shelf-Life Watch
              </h2>
              <p className="text-xs text-[#666057]">
                Batches ranked by earliest expiry with direct on-chain markdown controls
              </p>
            </div>

            <button
              type="button"
              onClick={() => onSelectTab('expiry-alerts')}
              className="px-3.5 py-2 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] hover:bg-[#F4F5E6] text-xs font-extrabold text-[#2D2620] flex items-center gap-1.5 cursor-pointer"
            >
              <span>Expiry Alerts</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {alerts.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] text-center text-xs text-[#666057]">
              No active Dark Store stock to monitor for expiry yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {alerts.slice(0, 4).map((a) => {
                const stStyle = getStateStyle(a.currentState);
                return (
                  <button
                    key={a.batchId}
                    type="button"
                    onClick={() => onSelectTab('expiry-alerts')}
                    className="w-full text-left p-3.5 rounded-2xl bg-[#FAF7F0]/80 hover:bg-[#F4F5E6] border border-[#E6E1D5] transition-colors flex flex-wrap items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-xl bg-white border border-[#E6E1D5] p-1.5 flex items-center justify-center flex-shrink-0">
                        <img
                          src={getProduceImage(a)}
                          alt={a.cropName}
                          onError={(e) => { e.currentTarget.src = resolveCategoryImage(a.category); }}
                          className="w-full h-full object-contain"
                        />
                      </div>

                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-extrabold text-[#2D2620] bg-white border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                            {a.batchId}
                          </span>
                          <span className="text-sm font-extrabold text-[#2D2620]">{a.cropName}</span>
                          <span
                            className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${stStyle.badgeClass}`}
                          >
                            {a.currentState}
                          </span>
                        </div>
                        <div className="text-xs text-[#666057] flex items-center gap-3">
                          <span>Intake: {a.intakeAt}</span>
                          <span className="font-mono font-bold text-[#3D4E2A]">
                            {formatInr(a.activePricePaise)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-extrabold">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border ${
                          a.urgency === 'CRITICAL' || a.urgency === 'EXPIRED'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : a.urgency === 'WARNING'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-[#EBF3E8] text-[#1E4620] border-[#B7D7B2]'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {formatCountdown(a.hoursRemaining)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Store Stock Strip with Produce Images */}
      <div className="bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-[#2D2620]">
            Active Store & Consumer Retail Listings ({filteredInventory.length})
          </h2>
          <button
            type="button"
            onClick={() => onSelectTab('inventory')}
            className="text-xs font-extrabold text-[#3D4E2A] hover:underline flex items-center gap-1 cursor-pointer"
          >
            Manage Inventory & Retail Listing <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {filteredInventory.length === 0 ? (
          <p className="text-xs text-[#666057]">No stock currently held in the Dark Store.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredInventory.slice(0, 6).map((item) => {
              const stStyle = getStateStyle(item.currentState);
              return (
                <div
                  key={item.batchId}
                  className="p-3.5 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] text-xs flex items-center gap-3"
                >
                  <div className="w-14 h-14 rounded-2xl bg-white border border-[#E6E1D5] p-1.5 flex items-center justify-center flex-shrink-0">
                    <img
                      src={getProduceImage(item)}
                      alt={item.cropName}
                      onError={(e) => { e.currentTarget.src = resolveCategoryImage(item.category); }}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-extrabold text-[#2D2620] truncate">{item.batchId}</span>
                      <span
                        className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border flex-shrink-0 ${stStyle.badgeClass}`}
                      >
                        {item.currentState}
                      </span>
                    </div>
                    <div className="text-sm font-extrabold text-[#2D2620] truncate">{item.cropName}</div>
                    <div className="flex items-center justify-between text-[#666057]">
                      <span>{item.binId} • {item.quantity}</span>
                      <span className="font-mono font-extrabold text-[#3D4E2A]">
                        {formatInr(item.activePricePaise)}
                      </span>
                    </div>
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
