import React, { useState, useEffect } from 'react';
import { X, ShieldCheck, CheckCircle2, Clock } from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { getBatchQRCodeImageUrl, getBatchConsumerPassportUrl } from '../../utils/qrHelper';
import { LargeQRModal } from '../../components/LargeQRModal';
import { BatchDropdownSelector } from '../components/BatchDropdownSelector';
import { PriceWaterfallCard } from '../components/PriceWaterfallCard';
import { formatInr, getBatchIdValue } from '../utils/format';

export const ViewJourneyModal = ({ isOpen, onClose, batchId }) => {
  const [availableBatches, setAvailableBatches] = useState([]);
  const [selectedBatch, setSelectedBatch] = useState(batchId || '');
  const [journeyData, setJourneyData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [isQRZoomOpen, setIsQRZoomOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    fetch(`${API_BASE_URL}/batches`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setAvailableBatches(data);
          if (!batchId || !data.some((b) => getBatchIdValue(b) === batchId)) {
            setSelectedBatch(getBatchIdValue(data[0]));
          } else {
            setSelectedBatch(batchId);
          }
        } else {
          setAvailableBatches([]);
          setSelectedBatch('');
        }
      })
      .catch(() => {
        setAvailableBatches([]);
      });
  }, [isOpen, batchId]);

  useEffect(() => {
    if (!isOpen || !selectedBatch) return;
    setLoading(true);
    setError(null);
    fetch(`${API_BASE_URL}/batches/${encodeURIComponent(selectedBatch)}/traceability?role=farmer`)
      .then((res) => {
        if (!res.ok) throw new Error(`Batch ${selectedBatch} not found on-chain`);
        return res.json();
      })
      .then((data) => setJourneyData(data))
      .catch((err) => {
        setError(err.message);
        setJourneyData(null);
      })
      .finally(() => setLoading(false));
  }, [isOpen, selectedBatch]);

  if (!isOpen) return null;

  const qrUrl = selectedBatch ? getBatchConsumerPassportUrl(selectedBatch) : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white rounded-3xl border border-[#E6E1D5] shadow-2xl overflow-hidden flex flex-col my-auto max-h-[90vh]">
        <div className="p-4 bg-[#FAF7F0] border-b border-[#E6E1D5] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#3D4E2A]" />
            <h3 className="text-base font-extrabold text-[#2D2620]">
              Batch Journey, Price Waterfall & QR Passport
            </h3>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white border border-[#E6E1D5] flex items-center justify-center text-[#666057] hover:text-[#2D2620] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Vertical Batch Selector */}
        <div className="p-4 bg-[#FAF7F0]/60 border-b border-[#E6E1D5]">
          <BatchDropdownSelector
            batches={availableBatches}
            selectedBatchId={selectedBatch}
            onSelect={(bId) => setSelectedBatch(bId)}
            label="Select Batch"
            compact
          />
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-10 text-center text-xs text-[#666057]">
              Loading live traceability & price trail...
            </div>
          ) : journeyData ? (
            <>
              {/* Batch Header & QR */}
              <div className="flex flex-wrap items-center justify-between gap-4 bg-[#FAF7F0] rounded-2xl border border-[#E6E1D5] p-4">
                <div>
                  <span className="font-mono text-xs font-bold text-[#556B2F]">
                    {journeyData.batchId}
                  </span>
                  <h4 className="text-lg font-extrabold text-[#2D2620]">{journeyData.product}</h4>
                  <p className="text-xs text-[#666057]">
                    Origin: {journeyData.originFarm} • Harvest: {journeyData.harvestDate} •{' '}
                    {journeyData.quantity}
                  </p>
                  <p className="text-[11px] font-mono text-[#3D4E2A] mt-1 break-all">{qrUrl}</p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsQRZoomOpen(true)}
                  className="p-2 bg-white rounded-xl border border-[#E6E1D5] hover:border-[#556B2F] cursor-pointer"
                  title="Zoom QR Code"
                >
                  <img
                    src={getBatchQRCodeImageUrl(journeyData.batchId)}
                    alt={`QR for ${journeyData.batchId}`}
                    className="w-20 h-20 object-contain"
                  />
                </button>
              </div>

              {/* Custody Timeline */}
              <div className="space-y-2">
                <h5 className="text-xs font-extrabold uppercase tracking-wider text-[#666057]">
                  Stage Timestamps
                </h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {(journeyData.steps || []).map((step, i) => {
                    const reached = Boolean(step.txHash || step.holder || step.timestamp !== 'Pending');
                    return (
                      <div
                        key={`${step.state}-${i}`}
                        className={`p-3 rounded-xl border ${
                          reached
                            ? 'bg-[#FAF7F0] border-[#C2CBAD]'
                            : 'bg-white border-dashed border-[#E6E1D5] opacity-75'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-bold text-[#2D2620]">
                          <span className="flex items-center gap-1.5">
                            {reached ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#3D4E2A]" />
                            ) : (
                              <Clock className="w-3.5 h-3.5 text-[#8C8275]" />
                            )}
                            {step.name}
                          </span>
                          <span className="font-mono text-[#3D4E2A]">
                            {step.settledPaise ? formatInr(step.settledPaise) : 'Pending'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#666057] mt-1 font-mono">
                          {step.timestamp || 'Pending'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Price Waterfall & Spoilage Remarks */}
              <PriceWaterfallCard
                priceTrail={journeyData.priceTrail}
                spoilageReports={journeyData.spoilageReports || []}
                compact
              />
            </>
          ) : (
            <div className="py-10 text-center text-xs text-[#666057]">
              No batches available to display yet.
            </div>
          )}
        </div>
      </div>

      <LargeQRModal
        isOpen={isQRZoomOpen}
        onClose={() => setIsQRZoomOpen(false)}
        batchId={journeyData?.batchId}
        productName={journeyData?.product}
      />
    </div>
  );
};
