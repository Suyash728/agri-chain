import React from 'react';
import { IndianRupee, AlertTriangle, TrendingUp, ShieldAlert } from 'lucide-react';
import { formatInr } from '../utils/format';

/**
 * Shared Farmer-scoped End-to-End INR Revenue Waterfall & Spoilage Audit cards.
 */
export const PriceWaterfallCard = ({ priceTrail, spoilageReports = [], compact = false }) => {
  if (!priceTrail) return null;

  const farmerPaise = priceTrail.farmerPricePaise ?? 0;
  const logisticsPaise = priceTrail.logisticsPricePaise ?? null;
  const darkstorePaise = priceTrail.darkstorePricePaise ?? null;
  const consumerPaise = priceTrail.consumerPricePaise ?? priceTrail.retailPricePaise ?? null;
  const activePaise = priceTrail.activePricePaise ?? farmerPaise;
  const totalDeduction = priceTrail.totalSpoilageDeductionPaise ?? 0;
  const farmerSharePct =
    priceTrail.farmerSharePct !== null && priceTrail.farmerSharePct !== undefined
      ? Number(priceTrail.farmerSharePct)
      : null;

  const waterfallRows = [
    {
      role: 'Farmer (Base Earnings)',
      amount: farmerPaise,
      rate: priceTrail.farmerRate,
      margin: null,
      tone: 'bg-[#F4F5E6] border-[#C2CBAD] text-[#2E3A1F]',
    },
    {
      role: 'Logistics Manager',
      amount: logisticsPaise,
      rate: priceTrail.logisticsRate,
      margin: priceTrail.logisticsMarginPaise,
      tone: 'bg-[#FAF7F0] border-[#E6E1D5] text-[#2D2620]',
    },
    {
      role: 'Dark Store Manager',
      amount: darkstorePaise,
      rate: priceTrail.darkstoreRate,
      margin: priceTrail.darkstoreMarginPaise,
      tone: 'bg-[#FAF7F0] border-[#E6E1D5] text-[#2D2620]',
    },
    {
      role: 'Consumer (Final Retail Price)',
      amount: consumerPaise,
      rate: priceTrail.consumerRate,
      margin: null,
      tone: 'bg-[#EBF3E8] border-[#B7D7B2] text-[#1E4620]',
    },
  ];

  return (
    <div className="space-y-4">
      {/* INR Price & Margin Waterfall */}
      <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 sm:p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#F4F5E6] border border-[#C2CBAD] flex items-center justify-center">
              <IndianRupee className="w-4 h-4 text-[#3D4E2A]" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[#2D2620]">
                End-to-End INR Price Waterfall
              </h3>
              <p className="text-[11px] text-[#666057]">
                Farmer → Logistics Manager → Dark Store Manager → Consumer
              </p>
            </div>
          </div>

          <div className="text-right">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#666057] block">
              Current On-Chain Asking Price
            </span>
            <span className="text-sm font-extrabold text-[#3D4E2A] font-mono">
              {formatInr(activePaise)}
            </span>
          </div>
        </div>

        <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2'} gap-2.5`}>
          {waterfallRows.map((row) => (
            <div key={row.role} className={`rounded-xl border p-3 ${row.tone}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold opacity-85">{row.role}</span>
                {row.rate && (
                  <span className="text-[10px] font-mono font-semibold opacity-75">
                    {row.rate}
                  </span>
                )}
              </div>
              <div className="text-base font-extrabold font-mono mt-1">
                {row.amount !== null ? formatInr(row.amount) : 'Pending stage'}
              </div>
              {row.margin !== null && row.margin !== undefined && (
                <div className="text-[11px] font-semibold mt-0.5 text-[#666057]">
                  Stage Margin: {row.margin >= 0 ? `+${formatInr(row.margin)}` : formatInr(row.margin)}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Farmer Share Progress Bar */}
        <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5]">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-bold text-[#2D2620] flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-[#3D4E2A]" />
              Farmer Share of Final Retail Price
            </span>
            <span className="font-extrabold text-[#3D4E2A]">
              {farmerSharePct !== null ? `${farmerSharePct.toFixed(1)}%` : 'Awaiting Retail Sale'}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#E6E1D5] overflow-hidden">
            <div
              className="h-full bg-[#3D4E2A] rounded-full transition-all duration-300"
              style={{
                width: `${farmerSharePct !== null ? Math.min(100, Math.max(0, farmerSharePct)) : 0}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* On-Chain Spoilage Remarks & Price Degradation */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${
          spoilageReports.length > 0 || totalDeduction > 0
            ? 'bg-amber-50/70 border-amber-300'
            : 'bg-white border-[#E6E1D5]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {spoilageReports.length > 0 ? (
              <AlertTriangle className="w-4 h-4 text-amber-700" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-[#556B2F]" />
            )}
            <h4 className="text-sm font-extrabold text-[#2D2620]">
              On-Chain Spoilage & Degradation Remarks
            </h4>
          </div>
          {totalDeduction > 0 ? (
            <span className="text-xs font-extrabold text-red-700 bg-red-100 border border-red-200 px-2.5 py-0.5 rounded-full font-mono">
              Total Deduction: -{formatInr(totalDeduction)}
            </span>
          ) : (
            <span className="text-xs font-bold text-[#3D4E2A] bg-[#F4F5E6] border border-[#C2CBAD] px-2.5 py-0.5 rounded-full">
              Zero Spoilage Recorded
            </span>
          )}
        </div>

        {spoilageReports.length === 0 ? (
          <p className="text-xs text-[#666057]">
            No downstream spoilage or damage deductions have been logged on-chain for this batch.
          </p>
        ) : (
          <div className="space-y-2.5">
            {spoilageReports.map((rep, idx) => (
              <div
                key={rep.id || `${rep.txHash}-${idx}`}
                className="bg-white rounded-xl border border-amber-200 p-3 space-y-1.5 text-xs shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-[#2D2620]">
                      {rep.reporterRole || 'Supply Chain Actor'}
                    </span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                      {rep.stageLabel || rep.stage}
                    </span>
                    {rep.deductionPct && (
                      <span className="text-[10px] font-bold text-red-700">
                        (-{rep.deductionPct})
                      </span>
                    )}
                  </div>
                  <span className="font-mono font-extrabold text-red-700">
                    -{formatInr(rep.deductionPaise)}
                  </span>
                </div>

                <p className="text-[#2D2620] font-medium">“{rep.remark}”</p>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#666057] pt-1 border-t border-amber-100 font-mono">
                  <span>
                    Price: {formatInr(rep.priceBeforePaise)} →{' '}
                    <strong className="text-[#2D2620]">{formatInr(rep.priceAfterPaise)}</strong>
                  </span>
                  <span>{rep.reportedAt || ''}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
