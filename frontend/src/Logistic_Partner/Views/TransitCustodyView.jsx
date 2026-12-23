import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Truck,
  CheckCircle2,
  AlertTriangle,
  Cpu,
  ArrowRight,
  Clock,
  RefreshCw,
  IndianRupee,
  Link2,
  Unlink,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { LogisticHeader } from '../components/LogisticHeader';
import { BatchDropdownSelector } from '../../Farmer/components/BatchDropdownSelector';
import { formatInr, getProduceImage, getStateStyle, getBatchIdValue, resolveCategoryImage } from '../../Farmer/utils/format';

export const TransitCustodyView = ({ initialBatchId = null, onOpenNotifications }) => {
  const [batches, setBatches] = useState([]);
  const [selectedBatchId, setSelectedBatchId] = useState(initialBatchId || '');
  const [traceData, setTraceData] = useState(null);
  const [iotData, setIotData] = useState(null);
  const [devices, setDevices] = useState([]);
  const [walletBalancePaise, setWalletBalancePaise] = useState(null);

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionBanner, setActionBanner] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  // Dark Store handoff pricing
  const [askingInr, setAskingInr] = useState('');

  // Spoilage form state
  const [spoilagePct, setSpoilagePct] = useState('10');
  const [spoilageRemark, setSpoilageRemark] = useState('');

  // Hardware ESP32 link state
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [newDeviceId, setNewDeviceId] = useState('');

  const loadBatchesAndDevices = useCallback(async () => {
    setLoading(true);
    try {
      const [batchRes, devRes, walRes] = await Promise.all([
        fetch(`${API_BASE_URL}/batches`),
        fetch(`${API_BASE_URL}/devices`),
        fetch(`${API_BASE_URL}/logistics/kpis`),
      ]);
      const batchList = batchRes.ok ? await batchRes.json() : [];
      const devList = devRes.ok ? await devRes.json() : [];
      const kpiData = walRes.ok ? await walRes.json() : null;

      if (Array.isArray(batchList)) {
        setBatches(batchList);
        setSelectedBatchId((prev) => {
          if (initialBatchId && batchList.some((b) => getBatchIdValue(b) === initialBatchId)) {
            return initialBatchId;
          }
          if (prev && batchList.some((b) => getBatchIdValue(b) === prev)) return prev;
          return (
            batchList.find((b) => b.currentState === 'IN_TRANSIT')?.batchId ||
            batchList.find((b) => b.currentState === 'REGISTERED')?.batchId ||
            batchList[0]?.batchId ||
            ''
          );
        });
      }
      if (Array.isArray(devList)) {
        const hardwareOnly = devList.filter((d) => d.kind === 'HARDWARE' || !String(d.deviceId).startsWith('SIM-'));
        setDevices(hardwareOnly);
        if (hardwareOnly.length > 0 && !selectedDeviceId) {
          setSelectedDeviceId(hardwareOnly[0].deviceId);
        }
      }
      if (kpiData) {
        setWalletBalancePaise(kpiData.walletBalancePaise ?? null);
      }
    } catch (_) {
      // handled cleanly via UI state
    } finally {
      setLoading(false);
    }
  }, [initialBatchId, selectedDeviceId]);

  const loadSelectedBatchDetail = useCallback(async (batchId) => {
    if (!batchId) {
      setTraceData(null);
      setIotData(null);
      return;
    }
    try {
      const [trRes, iotRes] = await Promise.all([
        fetch(`${API_BASE_URL}/batches/${encodeURIComponent(batchId)}/traceability?role=logistics`),
        fetch(`${API_BASE_URL}/batches/${encodeURIComponent(batchId)}/iot`),
      ]);
      const tr = trRes.ok ? await trRes.json() : null;
      const iotInfo = iotRes.ok ? await iotRes.json() : null;
      setTraceData(tr);
      setIotData(iotInfo);
      if (tr?.activePricePaise) {
        setAskingInr(((Number(tr.activePricePaise) * 1.15) / 100).toFixed(2));
      }
    } catch (_) {
      setTraceData(null);
    }
  }, []);

  useEffect(() => {
    loadBatchesAndDevices();
    const onUpdated = () => loadBatchesAndDevices();
    window.addEventListener('agrichain-data-updated', onUpdated);
    window.addEventListener('agrichain-data-reset', onUpdated);
    return () => {
      window.removeEventListener('agrichain-data-updated', onUpdated);
      window.removeEventListener('agrichain-data-reset', onUpdated);
    };
  }, [loadBatchesAndDevices]);

  useEffect(() => {
    if (selectedBatchId) {
      loadSelectedBatchDetail(selectedBatchId);
    }
  }, [selectedBatchId, loadSelectedBatchDetail]);

  const handleCustodyTransition = async (nextState, toRole, nextPricePaise = 0) => {
    if (!selectedBatchId) return;
    setActionLoading(true);
    setErrorMsg(null);
    setActionBanner(null);
    try {
      const res = await fetch(
        `${API_BASE_URL}/batches/${encodeURIComponent(selectedBatchId)}/custody`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            state: nextState,
            to_role: toRole,
            actor_role: toRole,
            price_paise: nextPricePaise,
          }),
        }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || 'On-chain custody transfer failed');

      setActionBanner(
        nextState === 'IN_TRANSIT'
          ? `Received ${selectedBatchId} into Logistics Transit. Settled ${formatInr(
              body.settled_paise
            )} to Farmer (Tx: ${body.tx_hash?.slice(0, 14)}...).`
          : `Handed off ${selectedBatchId} to Dark Store Manager (Tx: ${body.tx_hash?.slice(0, 14)}...).`
      );
      await Promise.all([loadBatchesAndDevices(), loadSelectedBatchDetail(selectedBatchId)]);
      window.dispatchEvent(new CustomEvent('agrichain-data-updated'));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleSubmitSpoilage = async (e) => {
    e.preventDefault();
    if (!selectedBatchId) return;
    const pctNum = parseFloat(spoilagePct);
    if (!pctNum || pctNum <= 0 || pctNum > 100 || !spoilageRemark.trim()) {
      setErrorMsg('Enter a spoilage percentage (0.01 - 100) and a remark.');
      return;
    }

    setActionLoading(true);
    setErrorMsg(null);
    setActionBanner(null);
    try {
      const bps = Math.round(pctNum * 100);
      const res = await fetch(
        `${API_BASE_URL}/batches/${encodeURIComponent(selectedBatchId)}/spoilage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reporter_role: 'logistics',
            deduction_bps: bps,
            remark: spoilageRemark.trim(),
          }),
        }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || 'Failed to record spoilage on-chain');

      setSpoilageRemark('');
      setActionBanner(
        `On-chain spoilage logged (-${formatInr(body.deduction_paise)}). New active price: ${formatInr(
          body.price_after_paise
        )}.`
      );
      await Promise.all([loadBatchesAndDevices(), loadSelectedBatchDetail(selectedBatchId)]);
      window.dispatchEvent(new CustomEvent('agrichain-data-updated'));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleLinkDevice = async (deviceIdToLink) => {
    if (!selectedBatchId || !deviceIdToLink) return;
    setActionLoading(true);
    setErrorMsg(null);
    try {
      if (newDeviceId.trim() && deviceIdToLink === newDeviceId.trim()) {
        const regRes = await fetch(`${API_BASE_URL}/devices/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            device_id: newDeviceId.trim(),
            label: `ESP32 Node (${newDeviceId.trim()})`,
            kind: 'HARDWARE',
          }),
        });
        if (!regRes.ok) throw new Error('Failed to register physical ESP32 device');
        setNewDeviceId('');
      }

      const res = await fetch(
        `${API_BASE_URL}/devices/${encodeURIComponent(deviceIdToLink)}/assign`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ batch_id: selectedBatchId, assigned_by: 'logistics' }),
        }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Failed to link ESP32 sensor');
      }
      setActionBanner(`Physical hardware ${deviceIdToLink} linked to ${selectedBatchId}.`);
      await Promise.all([loadBatchesAndDevices(), loadSelectedBatchDetail(selectedBatchId)]);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleUnlinkDevice = async (deviceId) => {
    setActionLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE_URL}/devices/${encodeURIComponent(deviceId)}/unassign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Unlinked from Logistics Manager portal' }),
      });
      if (!res.ok) throw new Error('Failed to unlink ESP32 sensor');
      setActionBanner(`Device ${deviceId} unlinked.`);
      await Promise.all([loadBatchesAndDevices(), loadSelectedBatchDetail(selectedBatchId)]);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const activePaise = traceData?.activePricePaise ?? 0;
  const linkedDevice = iotData?.devices?.[0] || null;
  const previewBps = Math.min(10000, Math.max(0, Math.round((parseFloat(spoilagePct) || 0) * 100)));
  const previewDeduction = Math.round((activePaise * previewBps) / 10000);
  const previewAfter = Math.max(0, activePaise - previewDeduction);
  const currentStateStyle = getStateStyle(traceData?.currentState);
  const visibleSteps = useMemo(
    () => (traceData?.steps || []).filter((s) => ['REGISTERED', 'IN_TRANSIT', 'IN_STORAGE'].includes(s.state)),
    [traceData]
  );

  return (
    <div className="space-y-5 animate-fade-in">
      <LogisticHeader
        title="Inventory & Transit Custody"
        subtitle="Receive batches from Farmer, log on-chain spoilage, link ESP32 hardware & hand off to Dark Store"
        walletBalancePaise={walletBalancePaise}
        onOpenNotifications={onOpenNotifications}
      />

      {/* Vertical Batch Selector */}
      <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#666057]">
            Active Shipment Selection (Vertical Dropdown)
          </span>
          <button
            type="button"
            onClick={() => selectedBatchId && loadSelectedBatchDetail(selectedBatchId)}
            className="text-xs font-bold text-[#666057] hover:text-[#2D2620] flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
        </div>

        <BatchDropdownSelector
          batches={batches}
          selectedBatchId={selectedBatchId}
          onSelect={(bId) => setSelectedBatchId(bId)}
          label=""
        />
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
          {errorMsg}
        </div>
      )}

      {actionBanner && (
        <div
          data-testid="logistics-custody-banner"
          className="p-3.5 rounded-2xl bg-[#EBF3E8] border border-[#B7D7B2] text-[#1E4620] text-xs font-bold flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-[#354424] flex-shrink-0" />
          <span>{actionBanner}</span>
        </div>
      )}

      {!traceData ? (
        <div className="bg-white rounded-2xl border border-[#E6E1D5] p-8 text-center text-xs text-[#666057]">
          {loading ? 'Loading batch custody state...' : 'No batches available yet.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* LEFT COLUMN: Custody State, Transfer Actions & Timestamps */}
          <div className="lg:col-span-6 space-y-5">
            <div className="bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <div className="w-14 h-14 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] p-1.5 flex items-center justify-center flex-shrink-0">
                    <img
                      src={getProduceImage({ product: traceData.product, category: traceData.category, image: traceData.image })}
                      alt={traceData.product}
                      onError={(e) => { e.currentTarget.src = resolveCategoryImage(traceData.category); }}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${currentStateStyle.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${currentStateStyle.dotClass}`} />
                      {currentStateStyle.label}
                    </span>
                    <h2 className="text-xl font-extrabold text-[#2D2620] mt-1.5">
                      {traceData.product}
                    </h2>
                    <p className="text-xs font-mono text-[#666057]">
                      {traceData.batchId} • {traceData.quantity}
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[10px] font-bold uppercase text-[#666057] block">
                    Current On-Chain Value
                  </span>
                  <span className="text-lg font-extrabold font-mono text-[#354424]">
                    {formatInr(traceData.activePricePaise)}
                  </span>
                </div>
              </div>

              {/* Action 1: Receive from Farmer (REGISTERED -> IN_TRANSIT) */}
              {traceData.currentState === 'REGISTERED' && (
                <div className="p-4 rounded-2xl bg-[#F4F5E6] border border-[#C2CBAD] space-y-3">
                  <div className="text-xs font-bold text-[#2E3A1F]">
                    Ready for Farm-Gate Pickup: Receiving debits {formatInr(traceData.activePricePaise)} from Logistics INR Wallet and credits Farmer on-chain.
                  </div>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleCustodyTransition('IN_TRANSIT', 'logistics', 0)}
                    className="w-full py-3 rounded-xl bg-[#354424] hover:bg-[#263218] text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Truck className="w-4 h-4" />
                    <span>{actionLoading ? 'Settling...' : 'Receive Batch from Farmer'}</span>
                  </button>
                </div>
              )}

              {/* Action 2: Hand off to Dark Store Manager (IN_TRANSIT -> IN_STORAGE) */}
              {traceData.currentState === 'IN_TRANSIT' && (
                <div className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#C2CBAD] space-y-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-[#2D2620]">
                      Hand Off to Dark Store Manager
                    </h3>
                    <p className="text-xs text-[#666057]">
                      Transfers custody (IN_TRANSIT → IN_STORAGE) and settles the asking price on-chain.
                    </p>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#666057] mb-1">
                      Logistics Asking Settlement Price (INR ₹)
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <IndianRupee className="w-3.5 h-3.5 text-[#666057] absolute left-3 top-3" />
                        <input
                          type="number"
                          step="any"
                          min="1"
                          value={askingInr}
                          onChange={(e) => setAskingInr(e.target.value)}
                          className="w-full pl-8 pr-3 py-2.5 rounded-xl bg-white border border-[#E6E1D5] text-xs font-mono font-bold text-[#2D2620]"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => {
                          const paise = Math.max(0, Math.round((parseFloat(askingInr) || 0) * 100));
                          handleCustodyTransition('IN_STORAGE', 'darkstore', paise);
                        }}
                        className="px-4 py-2.5 rounded-xl bg-[#354424] hover:bg-[#263218] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        <span>Hand Off to Dark Store</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {['IN_STORAGE', 'AT_RETAIL', 'SOLD'].includes(traceData.currentState) && (
                <div className="p-3.5 rounded-xl bg-[#EBF3E8] border border-[#B7D7B2] text-xs font-bold text-[#1E4620]">
                  Handed off to Dark Store Manager ({traceData.currentState}). Custody is now downstream.
                </div>
              )}

              {/* Custody Stamps (Scoped to Farmer -> Logistics -> Dark Store) */}
              <div className="space-y-2 pt-1">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#666057] block">
                  Transit Custody Timestamps
                </span>
                {visibleSteps.map((s, idx) => (
                  <div
                    key={`${s.state}-${idx}`}
                    className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between font-bold text-[#2D2620]">
                      <span className="flex items-center gap-1.5">
                        {s.txHash ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#354424]" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-[#8C8275]" />
                        )}
                        {s.name}
                      </span>
                      <span className="font-mono text-[#354424]">
                        {s.settledPaise ? formatInr(s.settledPaise) : s.state}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#666057] flex justify-between font-mono">
                      <span>{s.holder}</span>
                      <span>{s.timestamp}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: On-Chain Spoilage + Optional Physical ESP32 Linking */}
          <div className="lg:col-span-6 space-y-5">
            {/* On-Chain Spoilage Remarks Card */}
            <div className="bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700" />
                  <h3 className="text-sm font-extrabold text-[#2D2620]">
                    Submit On-Chain Spoilage Remark
                  </h3>
                </div>
                {traceData.totalSpoilageDeductionPaise > 0 && (
                  <span className="text-[11px] font-mono font-bold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                    Deductions: -{formatInr(traceData.totalSpoilageDeductionPaise)}
                  </span>
                )}
              </div>

              {traceData.currentState === 'REGISTERED' ? (
                <p className="text-xs text-[#666057] bg-[#FAF7F0] p-3 rounded-xl border border-[#E6E1D5]">
                  Receive this batch into Transit before logging transit spoilage remarks.
                </p>
              ) : (
                <form onSubmit={handleSubmitSpoilage} className="space-y-3 text-xs">
                  <div className="flex flex-wrap gap-2">
                    {[
                      { label: 'Minor (-5%)', val: '5' },
                      { label: 'Moderate (-15%)', val: '15' },
                      { label: 'Severe (-30%)', val: '30' },
                    ].map((preset) => (
                      <button
                        key={preset.val}
                        type="button"
                        onClick={() => setSpoilagePct(preset.val)}
                        className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer ${
                          spoilagePct === preset.val
                            ? 'bg-amber-100 border-amber-400 text-amber-900'
                            : 'bg-[#FAF7F0] border-[#E6E1D5] text-[#666057]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                    <input
                      type="number"
                      step="any"
                      min="0.1"
                      max="100"
                      value={spoilagePct}
                      onChange={(e) => setSpoilagePct(e.target.value)}
                      className="w-24 px-2.5 py-1.5 rounded-xl bg-white border border-[#E6E1D5] font-mono font-bold text-[#2D2620]"
                      placeholder="%"
                    />
                  </div>

                  <input
                    type="text"
                    required
                    value={spoilageRemark}
                    onChange={(e) => setSpoilageRemark(e.target.value)}
                    placeholder="e.g. Bruising noted on 12% of crates during highway transit"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] text-[#2D2620] font-medium focus:outline-none focus:border-[#556B2F]"
                  />

                  <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                    <span>
                      Current: {formatInr(activePaise)} → Degraded:{' '}
                      <strong className="text-red-700">{formatInr(previewAfter)}</strong>
                    </span>
                    <button
                      type="submit"
                      disabled={actionLoading}
                      className="px-4 py-2 rounded-xl bg-[#B85C38] hover:bg-[#9E4D1B] text-white font-sans font-extrabold text-xs cursor-pointer disabled:opacity-60"
                    >
                      {actionLoading ? 'Submitting...' : 'Log Spoilage & Degrade Price'}
                    </button>
                  </div>
                </form>
              )}

              {(traceData.spoilageReports || []).length > 0 && (
                <div className="space-y-2 pt-1">
                  {traceData.spoilageReports.map((rep, idx) => (
                    <div
                      key={rep.id || idx}
                      className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-xs space-y-1"
                    >
                      <div className="flex justify-between font-bold text-[#2D2620]">
                        <span>{rep.reporterRole} • {rep.stageLabel}</span>
                        <span className="font-mono text-red-700">-{formatInr(rep.deductionPaise)}</span>
                      </div>
                      <p className="text-[#2D2620]">“{rep.remark}”</p>
                      <div className="text-[11px] font-mono text-[#666057]">
                        {formatInr(rep.priceBeforePaise)} → {formatInr(rep.priceAfterPaise)} • {rep.reportedAt}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Minimal Optional Physical ESP32 Hardware Link Card */}
            <div className="bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-[#354424]" />
                  <h3 className="text-sm font-extrabold text-[#2D2620]">
                    Physical ESP32 Sensor Link (Optional)
                  </h3>
                </div>
                {linkedDevice && (
                  <span className="px-2 py-0.5 rounded-full bg-[#EBF3E8] text-[#1E4620] font-bold">
                    Linked: {linkedDevice.deviceId}
                  </span>
                )}
              </div>

              {linkedDevice ? (
                <div className="p-3.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] flex items-center justify-between gap-3">
                  <div>
                    <div className="font-extrabold text-[#2D2620]">
                      Active Node: {linkedDevice.deviceId}
                    </div>
                    <div className="text-[#666057] mt-0.5">
                      {iotData.latest
                        ? `Temp: ${iotData.latest.tempC}°C • Humidity: ${iotData.latest.humidityPct}%`
                        : 'Awaiting physical ESP32 telemetry sync (hardware/test_pentad)'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUnlinkDevice(linkedDevice.deviceId)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-[#E6E1D5] hover:bg-red-50 text-red-700 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Unlink className="w-3.5 h-3.5" /> Unlink
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {devices.length > 0 && (
                    <div className="flex items-center gap-2">
                      <select
                        value={selectedDeviceId}
                        onChange={(e) => setSelectedDeviceId(e.target.value)}
                        className="flex-1 px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] font-mono font-bold text-[#2D2620]"
                      >
                        {devices.map((d) => (
                          <option key={d.deviceId} value={d.deviceId}>
                            {d.deviceId} {d.label ? `(${d.label})` : ''}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleLinkDevice(selectedDeviceId)}
                        className="px-3.5 py-2 rounded-xl bg-[#354424] text-white font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" /> Link Node
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newDeviceId}
                      onChange={(e) => setNewDeviceId(e.target.value)}
                      placeholder="Register ESP32 Hardware ID (e.g. ESP32-NODE-01)"
                      className="flex-1 px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] text-[#2D2620]"
                    />
                    <button
                      type="button"
                      disabled={!newDeviceId.trim()}
                      onClick={() => handleLinkDevice(newDeviceId.trim())}
                      className="px-3.5 py-2 rounded-xl bg-white border border-[#E6E1D5] hover:bg-[#F4F5E6] font-bold text-[#2D2620] cursor-pointer disabled:opacity-50"
                    >
                      Register & Link
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
