import React, { useState, useEffect, useCallback } from 'react';
import {
  QrCode,
  Upload,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Sparkles,
  MapPin,
  Copy,
  Check,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { getBatchQRCodeImageUrl, getBatchConsumerPassportUrl } from '../../utils/qrHelper';
import { BatchDropdownSelector } from '../../Farmer/components/BatchDropdownSelector';
import { formatInr, formatRateInr, getStateStyle, getBatchIdValue } from '../../Farmer/utils/format';

function extractBatchIdFromInput(raw) {
  const txt = String(raw || '').trim();
  if (!txt) return '';
  try {
    if (txt.includes('http://') || txt.includes('https://') || txt.includes('batch=')) {
      const url = new URL(txt.startsWith('http') ? txt : `http://local${txt.startsWith('/') ? '' : '/'}${txt}`);
      const q = url.searchParams.get('batch');
      if (q) return q.trim();
    }
  } catch (_) {}
  return txt;
}

export const OriginQRTraceView = ({ initialBatchId = '', onSelectBatchId }) => {
  const [batches, setBatches] = useState([]);
  const [selectedBatchId, setSelectedBatchId] = useState(initialBatchId || '');
  const [qrInput, setQrInput] = useState('');
  const [traceData, setTraceData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [scanStatus, setScanStatus] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [copied, setCopied] = useState(false);

  // Consumer delivery spoilage form
  const [spoilagePct, setSpoilagePct] = useState('10');
  const [spoilageRemark, setSpoilageRemark] = useState('');
  const [spoilageBusy, setSpoilageBusy] = useState(false);
  const [spoilageBanner, setSpoilageBanner] = useState(null);

  const loadBatches = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/batches`);
      const list = res.ok ? await res.json() : [];
      if (Array.isArray(list)) {
        setBatches(list);
        setSelectedBatchId((prev) => {
          if (initialBatchId && list.some((b) => getBatchIdValue(b) === initialBatchId)) {
            return initialBatchId;
          }
          if (prev && list.some((b) => getBatchIdValue(b) === prev)) return prev;
          return (
            list.find((b) => b.currentState === 'SOLD')?.batchId ||
            (list[0] ? getBatchIdValue(list[0]) : '')
          );
        });
      }
    } catch (_) {}
  }, [initialBatchId]);

  const loadTrace = useCallback(async (batchId) => {
    if (!batchId) {
      setTraceData(null);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `${API_BASE_URL}/batches/${encodeURIComponent(batchId)}/traceability?role=consumer`
      );
      if (!res.ok) throw new Error(`Batch ${batchId} not found`);
      const data = await res.json();
      setTraceData(data);
    } catch (err) {
      setErrorMsg(err.message);
      setTraceData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBatches();
    const onUpdated = () => loadBatches();
    window.addEventListener('agrichain-data-updated', onUpdated);
    window.addEventListener('agrichain-data-reset', onUpdated);
    return () => {
      window.removeEventListener('agrichain-data-updated', onUpdated);
      window.removeEventListener('agrichain-data-reset', onUpdated);
    };
  }, [loadBatches]);

  useEffect(() => {
    if (initialBatchId && initialBatchId !== selectedBatchId) {
      setSelectedBatchId(initialBatchId);
    }
  }, [initialBatchId, selectedBatchId]);

  useEffect(() => {
    if (selectedBatchId) {
      loadTrace(selectedBatchId);
      if (onSelectBatchId) onSelectBatchId(selectedBatchId);
    }
  }, [selectedBatchId, loadTrace, onSelectBatchId]);

  const handleLookupSubmit = (e) => {
    e.preventDefault();
    const parsed = extractBatchIdFromInput(qrInput);
    if (!parsed) return;
    setSelectedBatchId(parsed);
    setScanStatus(`Resolved Batch ID: ${parsed}`);
  };

  const handleQrFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanStatus(null);
    try {
      if ('BarcodeDetector' in window) {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        const bitmap = await createImageBitmap(file);
        const codes = await detector.detect(bitmap);
        if (codes.length > 0 && codes[0].rawValue) {
          const parsed = extractBatchIdFromInput(codes[0].rawValue);
          setSelectedBatchId(parsed);
          setQrInput(codes[0].rawValue);
          setScanStatus(`Decoded QR image -> Batch ${parsed}`);
          return;
        }
      }
      setScanStatus('QR image loaded; if auto-decode is unavailable in this browser, paste the QR link or Batch ID.');
    } catch (_) {
      setScanStatus('Could not decode image automatically; paste Batch ID or trace link instead.');
    }
  };

  const handleConsumerSpoilage = async (e) => {
    e.preventDefault();
    if (!selectedBatchId || !spoilageRemark.trim()) return;
    const pct = parseFloat(spoilagePct);
    if (!pct || pct <= 0 || pct > 100) return;

    setSpoilageBusy(true);
    setErrorMsg(null);
    setSpoilageBanner(null);
    try {
      const res = await fetch(
        `${API_BASE_URL}/batches/${encodeURIComponent(selectedBatchId)}/spoilage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reporter_role: 'consumer',
            deduction_bps: Math.round(pct * 100),
            remark: spoilageRemark.trim(),
          }),
        }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || 'Failed to log spoilage remark');

      setSpoilageRemark('');
      setSpoilageBanner(
        `Consumer spoilage remark anchored on-chain (-${formatInr(body.deduction_paise)}).`
      );
      await loadTrace(selectedBatchId);
      window.dispatchEvent(new CustomEvent('agrichain-data-updated'));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSpoilageBusy(false);
    }
  };

  const priceTrail = traceData?.priceTrail;
  const qtyKg = priceTrail?.batchQtyKg ?? traceData?.quantityKg ?? null;
  const finalPricePaise = priceTrail?.consumerPricePaise ?? priceTrail?.activePricePaise ?? 0;
  const farmerSharePaise = priceTrail?.farmerPricePaise ?? 0;
  const farmerSharePct =
    priceTrail?.farmerSharePct !== null && priceTrail?.farmerSharePct !== undefined
      ? Number(priceTrail.farmerSharePct)
      : finalPricePaise > 0
      ? Number(((farmerSharePaise * 100) / finalPricePaise).toFixed(1))
      : null;

  const qrPassportUrl = selectedBatchId ? getBatchConsumerPassportUrl(selectedBatchId) : '';
  const stateStyle = getStateStyle(traceData?.currentState);

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Unified Origin & QR Trace Top Bar */}
      <div className="bg-white rounded-3xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-[#2D2620] flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[#3D4E2A]" />
              <span>Origin & QR Trace</span>
            </h1>
            <p className="text-xs text-[#666057]">
              Scan/paste a package QR code or pick a harvest batch to audit origin, Farmer share & spoilage history
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-6">
            <BatchDropdownSelector
              batches={batches}
              selectedBatchId={selectedBatchId}
              onSelect={(bId) => setSelectedBatchId(bId)}
              label="Select Harvest Batch (Vertical Dropdown)"
            />
          </div>

          <form onSubmit={handleLookupSubmit} className="lg:col-span-4 flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#666057] mb-1.5">
                Paste QR URL or Batch ID
              </label>
              <div className="flex items-center gap-2 bg-[#FAF7F0] border border-[#E6E1D5] rounded-xl px-3 py-2.5">
                <Search className="w-3.5 h-3.5 text-[#666057]" />
                <input
                  type="text"
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="/consumer/trace?batch=BAT-..."
                  className="w-full text-xs text-[#2D2620] bg-transparent focus:outline-none"
                />
              </div>
            </div>
            <button
              type="submit"
              className="px-3.5 py-2.5 rounded-xl bg-[#3D4E2A] hover:bg-[#2A371B] text-white text-xs font-extrabold cursor-pointer"
            >
              Trace
            </button>
          </form>

          <div className="lg:col-span-2">
            <label className="w-full px-3 py-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] hover:bg-[#F4F5E6] text-xs font-bold text-[#2D2620] flex items-center justify-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-[#3D4E2A]" />
              <span>Upload QR</span>
              <input type="file" accept="image/*" onChange={handleQrFileUpload} className="hidden" />
            </label>
          </div>
        </div>

        {scanStatus && (
          <div className="text-xs font-bold text-[#3D4E2A] bg-[#F4F5E6] border border-[#C2CBAD] rounded-xl px-3 py-2">
            {scanStatus}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
          {errorMsg}
        </div>
      )}

      {spoilageBanner && (
        <div
          data-testid="consumer-spoilage-banner"
          className="p-3.5 rounded-2xl bg-[#EBF3E8] border border-[#B7D7B2] text-[#1E4620] text-xs font-bold"
        >
          {spoilageBanner}
        </div>
      )}

      {loading && !traceData ? (
        <div className="bg-white rounded-3xl border border-[#E6E1D5] p-10 text-center text-xs text-[#666057]">
          Loading Consumer provenance transparency record...
        </div>
      ) : traceData ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* LEFT: Origin Card, QR Passport & Full 4-Stage Timestamped Journey */}
          <div className="lg:col-span-6 space-y-5">
            <div className="bg-white rounded-3xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${stateStyle.badgeClass}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${stateStyle.dotClass}`} />
                    {stateStyle.label}
                  </span>
                  <h2 className="text-xl font-extrabold text-[#2D2620] mt-2">{traceData.product}</h2>
                  <p className="text-xs font-mono text-[#666057]">{traceData.batchId}</p>
                </div>

                <img
                  src={getBatchQRCodeImageUrl(traceData.batchId)}
                  alt={`QR for ${traceData.batchId}`}
                  className="w-20 h-20 object-contain rounded-xl border border-[#E6E1D5] bg-[#FAF7F0] p-1.5"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs bg-[#FAF7F0] p-4 rounded-2xl border border-[#E6E1D5]">
                <div>
                  <span className="text-[#666057] flex items-center gap-1 text-[11px]">
                    <MapPin className="w-3 h-3 text-[#3D4E2A]" /> Farm Origin
                  </span>
                  <strong className="text-[#2D2620]">{traceData.originFarm}</strong>
                </div>
                <div>
                  <span className="text-[#666057] block text-[11px]">Harvest Date</span>
                  <strong className="text-[#2D2620]">{traceData.harvestDate}</strong>
                </div>
                <div>
                  <span className="text-[#666057] block text-[11px]">Lot Weight</span>
                  <strong className="text-[#2D2620]">{traceData.quantity}</strong>
                </div>
                <div>
                  <span className="text-[#666057] block text-[11px]">Current Holder</span>
                  <strong className="text-[#2D2620]">{traceData.currentHolder}</strong>
                </div>
              </div>

              <div className="flex items-center gap-2 bg-[#F4F5E6] border border-[#C2CBAD] rounded-xl px-3 py-2 text-[11px]">
                <code className="flex-1 font-mono text-[#2E3A1F] truncate">{qrPassportUrl}</code>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(qrPassportUrl);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    } catch (_) {}
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#C2CBAD] font-bold text-[#2E3A1F] flex items-center gap-1 cursor-pointer"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            {/* Timestamped 4-Stage Journey */}
            <div className="bg-white rounded-3xl border border-[#E6E1D5] p-5 shadow-xs space-y-3">
              <h3 className="text-sm font-extrabold text-[#2D2620]">
                Timestamped Farm-to-Consumer Journey
              </h3>
              <div className="space-y-2.5">
                {(traceData.steps || []).map((step, idx) => {
                  const reached = Boolean(step.txHash || step.timestamp !== 'Pending');
                  return (
                    <div
                      key={`${step.state}-${idx}`}
                      className={`p-3.5 rounded-2xl border text-xs space-y-1 ${
                        reached
                          ? 'bg-[#FAF7F0] border-[#C2CBAD]'
                          : 'bg-white border-dashed border-[#E6E1D5] opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold text-[#2D2620]">
                        <span className="flex items-center gap-2">
                          {reached ? (
                            <CheckCircle2 className="w-4 h-4 text-[#3D4E2A]" />
                          ) : (
                            <Clock className="w-4 h-4 text-[#8C8275]" />
                          )}
                          {step.name}
                        </span>
                        <span className="font-mono text-[#666057]">{step.timestamp}</span>
                      </div>
                      <div className="pl-6 text-[11px] text-[#666057]">
                        Custodian: <strong className="text-[#2D2620]">{step.holder}</strong>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* RIGHT: Final Price vs Farmer Fair Share & Spoilage Audit */}
          <div className="lg:col-span-6 space-y-5">
            <div className="bg-white rounded-3xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
              <h3 className="text-sm font-extrabold text-[#2D2620] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#3D4E2A]" />
                <span>Price Transparency & Farmer Fair Share</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5]">
                  <span className="text-[11px] font-bold text-[#666057] block">
                    {traceData.currentState === 'SOLD' ? 'Final Price Paid (Consumer)' : 'Active Retail Price'}
                  </span>
                  <span className="text-2xl font-extrabold font-mono text-[#2D2620] mt-1 block">
                    {formatRateInr(finalPricePaise, qtyKg)}
                  </span>
                  <span className="text-[11px] font-mono text-[#666057] block mt-0.5">
                    Lot Total ({traceData.quantity}): {formatInr(finalPricePaise)}
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-[#EBF3E8] border border-[#B7D7B2]">
                  <span className="text-[11px] font-bold text-[#1E4620] block">
                    Farmer Direct Earnings
                  </span>
                  <span className="text-2xl font-extrabold font-mono text-[#1E4620] mt-1 block">
                    {formatRateInr(farmerSharePaise, qtyKg)}
                  </span>
                  <span className="text-[11px] font-mono text-[#1E4620]/80 block mt-0.5">
                    Lot Total ({traceData.quantity}): {formatInr(farmerSharePaise)}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] space-y-2 text-xs">
                <div className="flex justify-between font-bold text-[#2D2620]">
                  <span>Farmer Share of Consumer Price</span>
                  <span className="text-[#3D4E2A]">
                    {farmerSharePct !== null ? `${farmerSharePct}%` : '—'}
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-[#E6E1D5] overflow-hidden">
                  <div
                    className="h-full bg-[#3D4E2A] rounded-full"
                    style={{
                      width: `${farmerSharePct !== null ? Math.min(100, Math.max(0, farmerSharePct)) : 0}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Chain Spoilage Remarks */}
            <div className="bg-white rounded-3xl border border-[#E6E1D5] p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-[#2D2620] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700" />
                  <span>Spoilage Remarks Recorded Along Chain</span>
                </h3>
                {priceTrail?.totalSpoilageDeductionPaise > 0 && (
                  <span className="text-xs font-mono font-extrabold text-red-700 bg-red-50 border border-red-200 px-2.5 py-0.5 rounded-full">
                    -{formatInr(priceTrail.totalSpoilageDeductionPaise)} Markdown
                  </span>
                )}
              </div>

              {(traceData.spoilageReports || []).length === 0 ? (
                <p className="text-xs text-[#666057]">
                  Zero spoilage incidents or deductions recorded along this batch's supply chain.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {traceData.spoilageReports.map((rep, idx) => (
                    <div
                      key={rep.id || idx}
                      className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200 text-xs space-y-1"
                    >
                      <div className="flex justify-between font-bold text-[#2D2620]">
                        <span>
                          {rep.reporterRole} • {rep.stageLabel}
                        </span>
                        <span className="font-mono text-red-700">
                          -{formatRateInr(rep.deductionPaise, qtyKg)} ({formatInr(rep.deductionPaise)})
                        </span>
                      </div>
                      <p className="text-[#2D2620]">“{rep.remark}”</p>
                      <div className="text-[11px] font-mono text-[#666057]">
                        {formatRateInr(rep.priceBeforePaise, qtyKg)} → {formatRateInr(rep.priceAfterPaise, qtyKg)} •{' '}
                        {rep.reportedAt}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {traceData.currentState === 'SOLD' && (
                <form onSubmit={handleConsumerSpoilage} className="pt-3 border-t border-[#E6E1D5] space-y-2 text-xs">
                  <label className="block font-extrabold text-[#2D2620]">
                    Report Post-Delivery Spoilage Remark
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="number"
                      step="any"
                      min="0.1"
                      max="100"
                      value={spoilagePct}
                      onChange={(e) => setSpoilagePct(e.target.value)}
                      className="w-20 px-2.5 py-2 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] font-mono font-bold"
                    />
                    <input
                      type="text"
                      required
                      value={spoilageRemark}
                      onChange={(e) => setSpoilageRemark(e.target.value)}
                      placeholder="Describe condition on arrival..."
                      className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5]"
                    />
                    <button
                      type="submit"
                      disabled={spoilageBusy}
                      className="px-4 py-2 rounded-xl bg-[#B85C38] hover:bg-[#9E4D1B] text-white font-extrabold cursor-pointer disabled:opacity-60"
                    >
                      {spoilageBusy ? 'Saving...' : 'Submit Remark'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-[#E6E1D5] p-8 text-center text-xs text-[#666057]">
          No batches found to trace yet.
        </div>
      )}
    </div>
  );
};
