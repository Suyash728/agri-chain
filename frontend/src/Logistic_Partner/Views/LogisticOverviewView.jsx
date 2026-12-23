import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowRight,
  Cpu,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { LogisticHeader } from '../components/LogisticHeader';
import {
  CATEGORY_META,
  formatInr,
  getProduceImage,
  getStateStyle,
  resolveCategoryImage,
} from '../../Farmer/utils/format';

export const LogisticOverviewView = ({ onSelectBatchForCustody, onNavigate, onOpenNotifications }) => {
  const [kpis, setKpis] = useState(null);
  const [availablePickups, setAvailablePickups] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [receivingId, setReceivingId] = useState(null);
  const [notice, setNotice] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [kpiRes, availRes, shipRes] = await Promise.all([
        fetch(`${API_BASE_URL}/logistics/kpis`),
        fetch(`${API_BASE_URL}/logistics/available-produce`),
        fetch(`${API_BASE_URL}/logistics/shipments`),
      ]);
      const kpiData = kpiRes.ok ? await kpiRes.json() : null;
      const availData = availRes.ok ? await availRes.json() : [];
      const shipData = shipRes.ok ? await shipRes.json() : [];

      setKpis(kpiData);
      setAvailablePickups(Array.isArray(availData) ? availData : []);
      setShipments(Array.isArray(shipData) ? shipData : []);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load Logistics overview');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
    const onUpdated = () => loadOverview();
    window.addEventListener('agrichain-data-updated', onUpdated);
    window.addEventListener('agrichain-data-reset', onUpdated);
    return () => {
      window.removeEventListener('agrichain-data-updated', onUpdated);
      window.removeEventListener('agrichain-data-reset', onUpdated);
    };
  }, [loadOverview]);

  const handleQuickReceive = async (batchId) => {
    setReceivingId(batchId);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch(`${API_BASE_URL}/batches/${encodeURIComponent(batchId)}/custody`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          state: 'IN_TRANSIT',
          to_role: 'logistics',
          actor_role: 'logistics',
          price_paise: 0,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || 'Pickup settlement failed');

      setNotice(
        `Batch ${batchId} received into Transit (${formatInr(body.settled_paise)} settled to Farmer on-chain).`
      );
      await loadOverview();
      window.dispatchEvent(new CustomEvent('agrichain-data-updated'));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setReceivingId(null);
    }
  };

  const activeTransit = shipments.filter((s) => s.state === 'IN_TRANSIT');
  const handedOff = shipments.filter((s) => s.state !== 'REGISTERED' && s.state !== 'IN_TRANSIT');

  const categoryBreakdown = useMemo(() => {
    const grouped = {};
    for (const meta of CATEGORY_META) {
      grouped[meta.id] = { ...meta, count: 0, totalKg: 0, totalPaise: 0 };
    }
    for (const s of shipments) {
      const cid = String(s.category || 'vegetables').toLowerCase();
      const target = grouped[cid] || grouped.vegetables;
      target.count += 1;
      target.totalKg += Number(s.quantityKg || 0);
      target.totalPaise += Number(s.activePricePaise || 0);
    }
    return Object.values(grouped);
  }, [shipments]);

  const filteredShipments = useMemo(() => {
    if (selectedCategory === 'all') return shipments;
    return shipments.filter(
      (s) => String(s.category || '').toLowerCase() === selectedCategory
    );
  }, [shipments, selectedCategory]);

  return (
    <div className="space-y-6 animate-fade-in">
      <LogisticHeader
        title="Overview & Active Shipments"
        subtitle="Logistics Manager • Live fleet custody, Farmer pickup settlements & INR wallet"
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
          data-testid="logistics-overview-notice"
          className="p-3.5 rounded-2xl bg-[#EBF3E8] border border-[#B7D7B2] text-[#1E4620] text-xs font-bold flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-[#354424] flex-shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* 4 Illustrated KPI Cards (Farmer-style warm pastel cards + PNG artwork) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('transactions')}
          style={{ backgroundColor: '#F4EEF8' }}
          className="text-left rounded-2xl p-4 sm:p-5 border border-[#E4D7EC] flex items-center justify-between hover:shadow-md transition-all cursor-pointer"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-[#3B3028] block mb-1">INR Wallet Balance</span>
            <div className="text-xl sm:text-2xl font-extrabold font-mono text-[#2D2620] tracking-tight truncate">
              {kpis ? formatInr(kpis.walletBalancePaise) : '₹ 0.00'}
            </div>
            <span className="text-[11px] font-bold text-[#7C3AED] mt-0.5 block">
              Credited: {kpis ? formatInr(kpis.totalCreditedPaise ?? 0) : '₹ 0.00'}
            </span>
          </div>
          <div className="w-14 h-14 sm:w-16 sm:h-16 flex-shrink-0 pl-2 flex items-center justify-center">
            <img src="/images/wallet_kpi.png" alt="INR Wallet" className="w-full h-full object-contain" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('custody')}
          style={{ backgroundColor: '#FDF3E7' }}
          className="text-left rounded-2xl p-4 sm:p-5 border border-[#F4E2CF] flex items-center justify-between hover:shadow-md transition-all cursor-pointer"
        >
          <div>
            <span className="text-xs font-semibold text-[#3B3028] block mb-1">Pending Pickups</span>
            <div className="text-2xl sm:text-3xl font-extrabold text-[#2D2620] tracking-tight">
              {kpis?.pendingPickups ?? availablePickups.length}
            </div>
            <span className="text-[11px] font-bold text-[#B85C38] mt-0.5 block">
              {kpis?.pendingKg ? `${kpis.pendingKg} kg at farm gate` : 'Ready for pickup'}
            </span>
          </div>
          <div className="w-14 h-14 sm:w-16 sm:h-16 flex-shrink-0 pl-2 flex items-center justify-center">
            <img src="/images/procurement_kpi.png" alt="Pending Pickups" className="w-full h-full object-contain" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('custody')}
          style={{ backgroundColor: '#EBF3FA' }}
          className="text-left rounded-2xl p-4 sm:p-5 border border-[#D6E3F2] flex items-center justify-between hover:shadow-md transition-all cursor-pointer"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-[#3B3028] block mb-1">Active In Transit</span>
            <div className="text-2xl sm:text-3xl font-extrabold text-[#2D2620] tracking-tight">
              {kpis?.inTransitCount ?? activeTransit.length}
            </div>
            <span className="text-[11px] font-bold text-[#2B6CB0] mt-0.5 block truncate">
              {kpis?.inTransitKg ? `${kpis.inTransitKg} kg • ${formatInr(kpis.fleetValuePaise ?? 0)}` : 'On-road fleet'}
            </span>
          </div>
          <div className="w-14 h-14 sm:w-16 sm:h-16 flex-shrink-0 pl-2 flex items-center justify-center">
            <img src="/images/logistics_truck_kpi.png" alt="Active Fleet" className="w-full h-full object-contain" />
          </div>
        </button>

        <div
          style={{ backgroundColor: '#F4F5E6' }}
          className="rounded-2xl p-4 sm:p-5 border border-[#E2E5D4] flex items-center justify-between"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-[#3B3028] block mb-1">Cold-Chain & Delivered</span>
            <div className="text-2xl sm:text-3xl font-extrabold text-[#2D2620] tracking-tight">
              {kpis?.deliveredCount ?? handedOff.length}
            </div>
            <span className="text-[11px] font-bold text-[#556B2F] mt-0.5 block truncate">
              {kpis?.coldChainHealthPct ?? 100}% valid • {kpis?.esp32FramesCount ?? 0} ESP32 frames
            </span>
          </div>
          <div className="w-14 h-14 sm:w-16 sm:h-16 flex-shrink-0 pl-2 flex items-center justify-center">
            <img src="/images/clipboard_kpi.png" alt="Delivered & Telemetry" className="w-full h-full object-contain" />
          </div>
        </div>
      </div>

      {/* Illustrated Produce Category Cargo Mix (Matches Farmer's CropOverview) */}
      <div className="bg-white border border-[#E6E1D5] rounded-2xl p-4 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-extrabold text-[#2D2620]">
              Fleet Produce Mix by Category
            </h2>
            <p className="text-xs text-[#666057]">
              Live agricultural cargo volume across tracked batches (click a category to filter)
            </p>
          </div>
          {selectedCategory !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className="px-3 py-1.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] text-xs font-extrabold text-[#354424] hover:bg-[#F4F5E6] cursor-pointer"
            >
              Show All ({shipments.length})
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
                    ? 'bg-[#F4F5E6] border-[#354424] shadow-sm'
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
                  {cat.count} {cat.count === 1 ? 'lot' : 'lots'} • {Math.round(cat.totalKg)} kg
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Two-Column Workspace: Pending Pickups + Active Transit */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Pending Farmer Pickups */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-extrabold text-[#2D2620]">
                Pending Pickups from Farmer
              </h2>
              <p className="text-xs text-[#666057]">
                Accept registered produce into Transit & settle Farmer INR wallet
              </p>
            </div>
            <button
              type="button"
              onClick={loadOverview}
              className="p-2 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] hover:bg-[#F4F5E6] cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#666057] ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {availablePickups.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] text-center text-xs text-[#666057]">
              No pending farm-gate pickups right now.
            </div>
          ) : (
            <div className="space-y-2.5">
              {availablePickups.map((item) => (
                <div
                  key={item.batchId}
                  className="p-3.5 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-white border border-[#E6E1D5] p-1.5 flex items-center justify-center flex-shrink-0">
                      <img
                        src={getProduceImage({ name: item.name, category: item.category, icon: item.icon })}
                        alt={item.name}
                        onError={(e) => { e.currentTarget.src = resolveCategoryImage(item.category); }}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="space-y-0.5 text-xs min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-extrabold text-[#2D2620] bg-white border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                          {item.batchId}
                        </span>
                        <span className="font-extrabold text-[#2D2620] truncate">{item.name}</span>
                      </div>
                      <div className="text-[#666057]">
                        {item.qty} • Asking:{' '}
                        <strong className="font-mono text-[#354424]">
                          {formatInr(item.pricePaise)}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={receivingId === item.batchId}
                    onClick={() => handleQuickReceive(item.batchId)}
                    className="px-3.5 py-2 rounded-xl bg-[#354424] hover:bg-[#263218] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    {receivingId === item.batchId ? 'Settling...' : 'Receive into Transit'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Active Shipments List */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-extrabold text-[#2D2620]">
                Fleet Custody & Shipment Tracker ({filteredShipments.length})
              </h2>
              <p className="text-xs text-[#666057]">
                Click any batch to manage Dark Store handoff, spoilage remarks, or ESP32 link
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('custody')}
              className="px-3.5 py-2 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] hover:bg-[#F4F5E6] text-xs font-extrabold text-[#2D2620] flex items-center gap-1.5 cursor-pointer"
            >
              <span>Manage Custody</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {filteredShipments.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] text-center text-xs text-[#666057]">
              No batches match this category yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredShipments.slice(0, 8).map((s) => {
                const stStyle = getStateStyle(s.state);
                const linkedDevice = s.iot?.devices?.[0];
                return (
                  <button
                    key={s.batchId}
                    type="button"
                    onClick={() => onSelectBatchForCustody(s.batchId)}
                    className="w-full text-left p-3.5 rounded-2xl bg-[#FAF7F0]/70 hover:bg-[#F4F5E6] border border-[#E6E1D5] transition-colors flex flex-wrap items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-xl bg-white border border-[#E6E1D5] p-1.5 flex items-center justify-center flex-shrink-0">
                        <img
                          src={getProduceImage(s)}
                          alt={s.product}
                          onError={(e) => { e.currentTarget.src = resolveCategoryImage(s.category); }}
                          className="w-full h-full object-contain"
                        />
                      </div>

                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-extrabold text-[#2D2620] bg-white border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                            {s.batchId}
                          </span>
                          <span className="text-sm font-extrabold text-[#2D2620]">{s.product}</span>
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${stStyle.badgeClass}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${stStyle.dotClass}`} />
                            {stStyle.label}
                          </span>
                          {s.isSpoiled && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                              <AlertTriangle className="w-3 h-3" /> Spoiled
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-[#666057] flex flex-wrap items-center gap-3">
                          <span>{s.quantity}</span>
                          <span className="font-mono font-bold text-[#354424]">
                            {formatInr(s.activePricePaise)}
                          </span>
                          {linkedDevice && (
                            <span className="inline-flex items-center gap-1 text-[#354424] font-bold">
                              <Cpu className="w-3 h-3" />
                              {linkedDevice.deviceId}
                              {s.tempValue !== null && s.tempValue !== undefined
                                ? ` (${s.tempValue.toFixed(1)}°C)`
                                : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <span className="text-xs font-extrabold text-[#354424] flex items-center gap-1">
                      Open <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
