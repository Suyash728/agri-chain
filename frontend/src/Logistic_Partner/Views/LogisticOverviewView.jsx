import React, { useState, useEffect, useCallback } from 'react';
import {
  Wallet,
  PackageCheck,
  Truck,
  ArrowRight,
  Cpu,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { LogisticHeader } from '../components/LogisticHeader';
import { formatInr, getStateStyle } from '../../Farmer/utils/format';

export const LogisticOverviewView = ({ onSelectBatchForCustody, onNavigate, onOpenNotifications }) => {
  const [kpis, setKpis] = useState(null);
  const [availablePickups, setAvailablePickups] = useState([]);
  const [shipments, setShipments] = useState([]);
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

      {/* 4 Minimal KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('transactions')}
          className="text-left bg-[#354424] text-white rounded-2xl p-4 sm:p-5 shadow-xs hover:bg-[#2A371B] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#D4DAC5] text-xs font-bold uppercase tracking-wider">
            <span>INR Wallet Balance</span>
            <Wallet className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold font-mono mt-2">
            {kpis ? formatInr(kpis.walletBalancePaise) : '₹ 0.00'}
          </div>
          <span className="text-[11px] text-[#D4DAC5] mt-1 block">On-chain Logistics Ledger</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('custody')}
          className="text-left bg-white rounded-2xl p-4 sm:p-5 border border-[#E6E1D5] shadow-xs hover:border-[#556B2F] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#666057] text-xs font-bold uppercase tracking-wider">
            <span>Pending Farmer Pickups</span>
            <PackageCheck className="w-4 h-4 text-[#B85C38]" />
          </div>
          <div className="text-2xl font-extrabold text-[#2D2620] mt-2">
            {kpis?.pendingPickups ?? availablePickups.length}
          </div>
          <span className="text-[11px] text-[#B85C38] font-bold mt-1 block">REGISTERED batches</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('custody')}
          className="text-left bg-white rounded-2xl p-4 sm:p-5 border border-[#E6E1D5] shadow-xs hover:border-[#556B2F] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#666057] text-xs font-bold uppercase tracking-wider">
            <span>Active In Transit</span>
            <Truck className="w-4 h-4 text-[#354424]" />
          </div>
          <div className="text-2xl font-extrabold text-[#2D2620] mt-2">
            {kpis?.inTransitCount ?? activeTransit.length}
          </div>
          <span className="text-[11px] text-[#556B2F] font-bold mt-1 block">IN_TRANSIT fleet</span>
        </button>

        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#E6E1D5] shadow-xs">
          <div className="flex items-center justify-between text-[#666057] text-xs font-bold uppercase tracking-wider">
            <span>Handed to Dark Store</span>
            <CheckCircle2 className="w-4 h-4 text-[#1E7E34]" />
          </div>
          <div className="text-2xl font-extrabold text-[#2D2620] mt-2">
            {kpis?.deliveredCount ?? handedOff.length}
          </div>
          <span className="text-[11px] text-[#666057] font-semibold mt-1 block">
            Settled on-chain
          </span>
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
                  <div className="space-y-0.5 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-extrabold text-[#2D2620] bg-white border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                        {item.batchId}
                      </span>
                      <span className="font-extrabold text-[#2D2620]">{item.name}</span>
                    </div>
                    <div className="text-[#666057]">
                      {item.qty} • Asking:{' '}
                      <strong className="font-mono text-[#354424]">
                        {formatInr(item.pricePaise)}
                      </strong>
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
                Fleet Custody & Shipment Tracker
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

          {shipments.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] text-center text-xs text-[#666057]">
              No batches recorded on-chain yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {shipments.slice(0, 8).map((s) => {
                const stStyle = getStateStyle(s.state);
                const linkedDevice = s.iot?.devices?.[0];
                return (
                  <button
                    key={s.batchId}
                    type="button"
                    onClick={() => onSelectBatchForCustody(s.batchId)}
                    className="w-full text-left p-3.5 rounded-2xl bg-[#FAF7F0]/70 hover:bg-[#F4F5E6] border border-[#E6E1D5] transition-colors flex flex-wrap items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="space-y-1">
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
                        <span>Value: {formatInr(s.activePricePaise)}</span>
                        {linkedDevice && (
                          <span className="inline-flex items-center gap-1 text-[#354424] font-bold">
                            <Cpu className="w-3 h-3" />
                            ESP32: {linkedDevice.deviceId}
                            {s.tempValue !== null && s.tempValue !== undefined
                              ? ` (${s.tempValue.toFixed(1)}°C)`
                              : ''}
                          </span>
                        )}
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
