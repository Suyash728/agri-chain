import React, { useState, useEffect, useCallback } from 'react';
import {
  Wallet,
  Truck,
  Package,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  RefreshCw,
  Clock,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { DarkStoreHeader } from '../components/DarkStoreHeader';
import { formatInr, getStateStyle } from '../../Farmer/utils/format';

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

      {/* 4 Clean KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onSelectTab('transactions')}
          className="text-left bg-[#3D4E2A] text-white rounded-2xl p-4 sm:p-5 shadow-xs hover:bg-[#2A371B] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#D4DAC5] text-xs font-bold uppercase tracking-wider">
            <span>INR Wallet Balance</span>
            <Wallet className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold font-mono mt-2">
            {kpis ? formatInr(kpis.walletBalancePaise) : '₹ 0.00'}
          </div>
          <span className="text-[11px] text-[#D4DAC5] mt-1 block">RETAILER_ROLE Ledger</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('inventory')}
          className="text-left bg-white rounded-2xl p-4 sm:p-5 border border-[#E6E1D5] shadow-xs hover:border-[#556B2F] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#666057] text-xs font-bold uppercase tracking-wider">
            <span>Incoming Transit</span>
            <Truck className="w-4 h-4 text-[#B85C38]" />
          </div>
          <div className="text-2xl font-extrabold text-[#2D2620] mt-2">
            {kpis?.incomingCount ?? inbound.length}
          </div>
          <span className="text-[11px] text-[#B85C38] font-bold mt-1 block">
            Awaiting store intake
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('inventory')}
          className="text-left bg-white rounded-2xl p-4 sm:p-5 border border-[#E6E1D5] shadow-xs hover:border-[#556B2F] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#666057] text-xs font-bold uppercase tracking-wider">
            <span>Store & Retail SKUs</span>
            <Package className="w-4 h-4 text-[#3D4E2A]" />
          </div>
          <div className="text-2xl font-extrabold text-[#2D2620] mt-2">
            {kpis?.totalProducts ?? inventory.length}
          </div>
          <span className="text-[11px] text-[#3D4E2A] font-bold mt-1 block font-mono">
            Value: {kpis?.inventoryValue || '₹ 0.00'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('expiry-alerts')}
          className="text-left bg-white rounded-2xl p-4 sm:p-5 border border-[#E6E1D5] shadow-xs hover:border-amber-400 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#666057] text-xs font-bold uppercase tracking-wider">
            <span>Expiry Alerts</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-[#2D2620] mt-2">
            {kpis?.expiryAlerts ?? 0}
          </div>
          <span className="text-[11px] text-amber-700 font-bold mt-1 block">
            Expiring &le; 48 hours
          </span>
        </button>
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
                  <div className="space-y-0.5 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-extrabold text-[#2D2620] bg-white border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                        {item.batchId}
                      </span>
                      <span className="font-extrabold text-[#2D2620]">{item.cropName}</span>
                    </div>
                    <div className="text-[#666057]">
                      {item.quantity} • Settlement:{' '}
                      <strong className="font-mono text-[#3D4E2A]">
                        {formatInr(item.activePricePaise)}
                      </strong>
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
                    <div className="space-y-1">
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

      {/* Store Stock Strip */}
      <div className="bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-[#2D2620]">
            Active Store & Consumer Retail Listings ({inventory.length})
          </h2>
          <button
            type="button"
            onClick={() => onSelectTab('inventory')}
            className="text-xs font-extrabold text-[#3D4E2A] hover:underline flex items-center gap-1 cursor-pointer"
          >
            Manage Inventory & Retail Listing <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {inventory.length === 0 ? (
          <p className="text-xs text-[#666057]">No stock currently held in the Dark Store.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {inventory.slice(0, 6).map((item) => {
              const stStyle = getStateStyle(item.currentState);
              return (
                <div
                  key={item.batchId}
                  className="p-3.5 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-extrabold text-[#2D2620]">{item.batchId}</span>
                    <span
                      className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${stStyle.badgeClass}`}
                    >
                      {item.currentState}
                    </span>
                  </div>
                  <div className="text-sm font-extrabold text-[#2D2620]">{item.cropName}</div>
                  <div className="flex items-center justify-between text-[#666057]">
                    <span>{item.binId} • {item.quantity}</span>
                    <span className="font-mono font-extrabold text-[#3D4E2A]">
                      {formatInr(item.activePricePaise)}
                    </span>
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
