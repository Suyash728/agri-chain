import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  QrCode,
  CheckCircle2,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { getBatchQRCodeImageUrl, getBatchConsumerPassportUrl } from '../../utils/qrHelper';
import { LargeQRModal } from '../../components/LargeQRModal';
import { BatchDropdownSelector } from '../components/BatchDropdownSelector';
import { PriceWaterfallCard } from '../components/PriceWaterfallCard';
import { formatInr, getStateStyle, getBatchIdValue } from '../utils/format';

export const TraceabilityView = ({ onBack, initialBatchId = null }) => {
  const [batches, setBatches] = useState([]);
  const [selectedBatchId, setSelectedBatchId] = useState(initialBatchId || '');
  const [traceData, setTraceData] = useState(null);
  const [loadingBatches, setLoadingBatches] = useState(true);
  const [loadingTrace, setLoadingTrace] = useState(false);
  const [error, setError] = useState(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isQRZoomOpen, setIsQRZoomOpen] = useState(false);

  const loadBatches = useCallback(async () => {
    setLoadingBatches(true);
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
          return list[0] ? getBatchIdValue(list[0]) : '';
        });
      }
    } catch (_) {
      setBatches([]);
    } finally {
      setLoadingBatches(false);
    }
  }, [initialBatchId]);

  const loadTraceability = useCallback(async (batchId) => {
    if (!batchId) {
      setTraceData(null);
      return;
    }
    setLoadingTrace(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_BASE_URL}/batches/${encodeURIComponent(batchId)}/traceability?role=farmer`
      );
      if (!res.ok) {
        throw new Error(`Batch ${batchId} traceability record unavailable`);
      }
      const data = await res.json();
      setTraceData(data);
    } catch (err) {
      setError(err.message);
      setTraceData(null);
    } finally {
      setLoadingTrace(false);
    }
  }, []);

  useEffect(() => {
    loadBatches();
    const refresh = () => loadBatches();
    window.addEventListener('agrichain-data-updated', refresh);
    window.addEventListener('agrichain-data-reset', refresh);
    return () => {
      window.removeEventListener('agrichain-data-updated', refresh);
      window.removeEventListener('agrichain-data-reset', refresh);
    };
  }, [loadBatches]);

  useEffect(() => {
    if (selectedBatchId) {
      loadTraceability(selectedBatchId);
    }
  }, [selectedBatchId, loadTraceability]);

  const consumerQrUrl = selectedBatchId ? getBatchConsumerPassportUrl(selectedBatchId) : '';
  const stateStyle = getStateStyle(traceData?.currentState);

  const copyQrLink = async () => {
    if (!consumerQrUrl) return;
    try {
      await navigator.clipboard.writeText(consumerQrUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch (_) {}
  };

  return (
    <div className="space-y-5">
      {/* Header + Vertical Batch Selector */}
      <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="w-9 h-9 rounded-full bg-[#FAF7F0] flex items-center justify-center text-[#3B3028] hover:bg-[#E6E1D5] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#2D2620]">
                Batch Traceability & Margin Waterfall
              </h1>
              <p className="text-xs text-[#666057]">
                Live custody timestamps, INR revenue split, on-chain spoilage audit & synced consumer QR
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => selectedBatchId && loadTraceability(selectedBatchId)}
            className="px-3.5 py-2 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] hover:bg-[#F4F5E6] text-xs font-bold text-[#2D2620] flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingTrace ? 'animate-spin' : ''}`} />
            <span>Sync Chain State</span>
          </button>
        </div>

        <BatchDropdownSelector
          batches={batches}
          selectedBatchId={selectedBatchId}
          onSelect={(bId) => setSelectedBatchId(bId)}
          label="Select Harvest Batch (Vertical Dropdown)"
          emptyText={loadingBatches ? 'Loading batches...' : 'No batches registered yet.'}
        />
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
          {error}
        </div>
      )}

      {!loadingBatches && batches.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#E6E1D5] p-10 text-center space-y-2">
          <p className="text-base font-extrabold text-[#2D2620]">No harvest batches recorded yet</p>
          <p className="text-xs text-[#666057]">
            Register a harvest batch in Orders or use the Admin panel to seed sample chain transactions.
          </p>
        </div>
      ) : loadingTrace && !traceData ? (
        <div className="bg-white rounded-3xl border border-[#E6E1D5] p-10 text-center text-xs text-[#666057]">
          Loading batch provenance & INR waterfall...
        </div>
      ) : (
        traceData && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* LEFT COLUMN: QR Passport & Custody Timeline */}
            <div className="lg:col-span-5 space-y-5">
              {/* Scannable Consumer QR Passport */}
              <div className="bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${stateStyle.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${stateStyle.dotClass}`} />
                      {stateStyle.label}
                    </span>
                    <h2 className="text-xl font-extrabold text-[#2D2620] mt-2">
                      {traceData.product}
                    </h2>
                    <p className="text-xs text-[#666057] font-mono mt-0.5">{traceData.batchId}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsQRZoomOpen(true)}
                    className="p-2 bg-[#FAF7F0] rounded-xl border border-[#E6E1D5] hover:border-[#556B2F] transition-colors cursor-pointer flex-shrink-0"
                    title="Enlarge Batch QR Passport"
                  >
                    <img
                      src={getBatchQRCodeImageUrl(traceData.batchId)}
                      alt={`QR Code for ${traceData.batchId}`}
                      className="w-20 h-20 object-contain"
                    />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs bg-[#FAF7F0] p-3.5 rounded-xl border border-[#E6E1D5]">
                  <div>
                    <span className="text-[#666057] block text-[11px]">Origin Plot</span>
                    <span className="font-bold text-[#2D2620]">{traceData.originFarm}</span>
                  </div>
                  <div>
                    <span className="text-[#666057] block text-[11px]">Harvest Date</span>
                    <span className="font-bold text-[#2D2620]">{traceData.harvestDate}</span>
                  </div>
                  <div>
                    <span className="text-[#666057] block text-[11px]">Weight</span>
                    <span className="font-bold text-[#2D2620]">{traceData.quantity}</span>
                  </div>
                  <div>
                    <span className="text-[#666057] block text-[11px]">Current Holder</span>
                    <span className="font-bold text-[#2D2620]">{traceData.currentHolder}</span>
                  </div>
                </div>

                {/* Consumer QR URL preview & actions */}
                <div className="p-3 rounded-xl bg-[#F4F5E6] border border-[#C2CBAD] space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#2E3A1F]">
                    <span className="flex items-center gap-1.5">
                      <QrCode className="w-3.5 h-3.5" /> Synced Consumer QR Route
                    </span>
                    <a
                      href={consumerQrUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 underline hover:text-[#3D4E2A]"
                    >
                      Open <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <div className="flex items-center gap-2">
                    <code
                      data-testid="qr-passport-url"
                      className="flex-1 text-[10px] font-mono bg-white border border-[#C2CBAD] rounded-lg px-2.5 py-1.5 text-[#2D2620] truncate"
                    >
                      {consumerQrUrl}
                    </code>
                    <button
                      type="button"
                      onClick={copyQrLink}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-[#C2CBAD] text-[11px] font-bold text-[#2E3A1F] hover:bg-[#FAF7F0] flex items-center gap-1 cursor-pointer"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Custody Handover Timeline */}
              <div className="bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-[#2D2620] flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#3D4E2A]" />
                    <span>Custody Timeline (On-Chain Stamps)</span>
                  </h3>
                </div>

                <div className="space-y-3">
                  {(traceData.steps || []).map((step, idx) => {
                    const reached = Boolean(step.txHash || step.holder || step.timestamp !== 'Pending');
                    return (
                      <div
                        key={`${step.state}-${idx}`}
                        className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                          reached
                            ? 'bg-[#FAF7F0] border-[#C2CBAD]'
                            : 'bg-white border-dashed border-[#E6E1D5] opacity-75'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {reached ? (
                              <CheckCircle2 className="w-4 h-4 text-[#3D4E2A] flex-shrink-0" />
                            ) : (
                              <Clock className="w-4 h-4 text-[#8C8275] flex-shrink-0" />
                            )}
                            <span className="font-extrabold text-[#2D2620]">{step.name}</span>
                          </div>
                          <span className="font-mono text-[11px] font-bold text-[#3D4E2A]">
                            {step.settledPaise
                              ? `Settled ${formatInr(step.settledPaise)}`
                              : step.state || 'PENDING'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#666057] pl-6">
                          <span>{step.holder || 'Awaiting custody transfer'}</span>
                          <span className="font-mono">{step.timestamp || 'Pending'}</span>
                        </div>

                        {step.txHash && (
                          <div className="text-[10px] font-mono text-[#666057] pl-6 truncate">
                            Tx: {step.txHash}
                            {step.blockNumber ? ` • Block #${step.blockNumber}` : ''}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: End-to-End Price Waterfall & Spoilage Audit */}
            <div className="lg:col-span-7">
              <PriceWaterfallCard
                priceTrail={traceData.priceTrail}
                spoilageReports={traceData.spoilageReports || []}
              />
            </div>
          </div>
        )
      )}

      <LargeQRModal
        isOpen={isQRZoomOpen}
        onClose={() => setIsQRZoomOpen(false)}
        batchId={traceData?.batchId}
        productName={traceData?.product}
      />
    </div>
  );
};
