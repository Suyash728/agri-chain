import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  AlertTriangle,
  Clock,
  Search,
  RefreshCw,
  CheckCircle2,
  Thermometer,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { DarkStoreHeader } from '../components/DarkStoreHeader';
import { formatInr, getProduceImage, getStateStyle, resolveCategoryImage } from '../../Farmer/utils/format';

function formatExactRemaining(hours) {
  if (hours === null || hours === undefined) return 'Unknown shelf-life';
  const h = Number(hours);
  if (h <= 0) return 'Expired (0h remaining)';
  const days = Math.floor(h / 24);
  const remHours = (h % 24).toFixed(1);
  if (days > 0) {
    return `${days} day${days > 1 ? 's' : ''} ${remHours} hrs remaining`;
  }
  return `${remHours} hrs remaining`;
}

export const DarkStoreExpiryAlertsView = ({ onBack, onOpenNotifications }) => {
  const [alertsData, setAlertsData] = useState({ counts: {}, totalCount: 0, alerts: [] });
  const [walletBalancePaise, setWalletBalancePaise] = useState(null);
  const [loading, setLoading] = useState(true);
  const [urgencyFilter, setUrgencyFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Per-batch inline spoilage markdown form state
  const [markdownPctByBatch, setMarkdownPctByBatch] = useState({});
  const [remarkByBatch, setRemarkByBatch] = useState({});
  const [submittingBatch, setSubmittingBatch] = useState(null);
  const [banner, setBanner] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const loadExpiryAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const [expRes, kpiRes] = await Promise.all([
        fetch(`${API_BASE_URL}/darkstore/expiry-alerts`),
        fetch(`${API_BASE_URL}/darkstore/kpis`),
      ]);
      if (expRes.ok) {
        const data = await expRes.json();
        setAlertsData(data);
        setMarkdownPctByBatch((prev) => {
          const next = { ...prev };
          for (const a of data.alerts || []) {
            if (!next[a.batchId]) next[a.batchId] = '15';
          }
          return next;
        });
      }
      if (kpiRes.ok) {
        const kpis = await kpiRes.json();
        setWalletBalancePaise(kpis.walletBalancePaise ?? null);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load expiry alerts');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadExpiryAlerts();
    const onUpdated = () => loadExpiryAlerts();
    window.addEventListener('agrichain-data-updated', onUpdated);
    window.addEventListener('agrichain-data-reset', onUpdated);
    return () => {
      window.removeEventListener('agrichain-data-updated', onUpdated);
      window.removeEventListener('agrichain-data-reset', onUpdated);
    };
  }, [loadExpiryAlerts]);

  const handleLogSpoilage = async (batchId) => {
    const pct = parseFloat(markdownPctByBatch[batchId] || '0');
    const remark = (remarkByBatch[batchId] || '').trim();
    if (!pct || pct <= 0 || pct > 100 || !remark) {
      setErrorMsg('Enter a valid markdown percentage (0.1 - 100) and a spoilage remark.');
      return;
    }

    setSubmittingBatch(batchId);
    setErrorMsg(null);
    setBanner(null);
    try {
      const res = await fetch(`${API_BASE_URL}/batches/${encodeURIComponent(batchId)}/spoilage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reporter_role: 'darkstore',
          deduction_bps: Math.round(pct * 100),
          remark,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || 'On-chain spoilage markdown failed');

      setRemarkByBatch((prev) => ({ ...prev, [batchId]: '' }));
      setBanner(
        `Spoilage remark recorded on-chain for ${batchId}: price adjusted from ${formatInr(
          body.price_before_paise
        )} to ${formatInr(body.price_after_paise)} (-${formatInr(body.deduction_paise)}).`
      );
      await loadExpiryAlerts();
      window.dispatchEvent(new CustomEvent('agrichain-data-updated'));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSubmittingBatch(null);
    }
  };

  const alerts = alertsData.alerts || [];
  const counts = alertsData.counts || {};

  const filteredAlerts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return alerts.filter((a) => {
      if (urgencyFilter !== 'ALL' && a.urgency !== urgencyFilter) return false;
      if (!q) return true;
      return (
        String(a.batchId || '').toLowerCase().includes(q) ||
        String(a.cropName || '').toLowerCase().includes(q) ||
        String(a.currentState || '').toLowerCase().includes(q)
      );
    });
  }, [alerts, urgencyFilter, searchQuery]);

  const totalAtRiskPaise = alerts.reduce((acc, a) => acc + Number(a.activePricePaise || 0), 0);

  return (
    <div className="space-y-5 animate-fade-in">
      <DarkStoreHeader
        title="Expiry Alerts"
        subtitle="Shelf-life countdowns, storage intake timestamps & direct on-chain spoilage markdowns"
        walletBalancePaise={walletBalancePaise}
        onOpenNotifications={onOpenNotifications}
      />

      {/* Urgency Summary Filter Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { key: 'ALL', label: 'All Stock', count: alerts.length, tone: 'bg-white border-[#E6E1D5] text-[#2D2620]' },
          { key: 'CRITICAL', label: 'Critical (≤24h)', count: counts.critical ?? 0, tone: 'bg-red-50 border-red-200 text-red-800' },
          { key: 'WARNING', label: 'Warning (≤72h)', count: counts.warning ?? 0, tone: 'bg-amber-50 border-amber-200 text-amber-800' },
          { key: 'HEALTHY', label: 'Healthy (>72h)', count: counts.healthy ?? 0, tone: 'bg-[#EBF3E8] border-[#B7D7B2] text-[#1E4620]' },
        ].map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => setUrgencyFilter(card.key)}
            className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${card.tone} ${
              urgencyFilter === card.key ? 'ring-2 ring-[#3D4E2A] shadow-xs' : 'hover:opacity-90'
            }`}
          >
            <span className="text-[11px] font-extrabold uppercase tracking-wider block opacity-80">
              {card.label}
            </span>
            <span className="text-2xl font-extrabold font-mono mt-1 block">{card.count}</span>
          </button>
        ))}

        <div className="p-3.5 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] text-[#2D2620]">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#666057] block">
            Monitored Stock Value
          </span>
          <span className="text-lg font-extrabold font-mono text-[#3D4E2A] mt-1 block">
            {formatInr(totalAtRiskPaise)}
          </span>
        </div>
      </div>

      {/* Search Bar & Back/Refresh */}
      <div className="bg-white rounded-2xl border border-[#E6E1D5] p-4 shadow-xs flex flex-wrap items-center gap-3">
        {onBack && (
          <button
            onClick={onBack}
            className="w-9 h-9 rounded-full bg-[#FAF7F0] flex items-center justify-center text-[#3B3028] hover:bg-[#E6E1D5] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}

        <div className="flex-1 min-w-[220px] flex items-center gap-2 bg-[#FAF7F0] border border-[#E6E1D5] rounded-xl px-3 py-2.5">
          <Search className="w-4 h-4 text-[#666057]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by Batch ID, crop name, or state..."
            className="w-full text-xs text-[#2D2620] bg-transparent focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={loadExpiryAlerts}
          className="px-3.5 py-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] hover:bg-[#F4F5E6] text-xs font-bold text-[#2D2620] flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
          {errorMsg}
        </div>
      )}

      {banner && (
        <div
          data-testid="expiry-spoilage-banner"
          className="p-3.5 rounded-2xl bg-[#EBF3E8] border border-[#B7D7B2] text-[#1E4620] text-xs font-bold flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-[#3D4E2A] flex-shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {/* Descriptive Per-Batch Expiry Alert Cards */}
      {loading && alerts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E6E1D5] p-8 text-center text-xs text-[#666057]">
          Loading Dark Store expiry alerts...
        </div>
      ) : filteredAlerts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E6E1D5] p-8 text-center text-xs text-[#666057]">
          No stored batches match this expiry filter right now.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredAlerts.map((item) => {
            const stStyle = getStateStyle(item.currentState);
            const pctStr = markdownPctByBatch[item.batchId] || '15';
            const bps = Math.min(10000, Math.max(0, Math.round((parseFloat(pctStr) || 0) * 100)));
            const activePaise = Number(item.activePricePaise || 0);
            const previewDeduction = Math.round((activePaise * bps) / 10000);
            const previewAfter = Math.max(0, activePaise - previewDeduction);

            const urgencyBadge =
              item.urgency === 'CRITICAL' || item.urgency === 'EXPIRED'
                ? 'bg-red-100 text-red-800 border-red-300'
                : item.urgency === 'WARNING'
                ? 'bg-amber-100 text-amber-900 border-amber-300'
                : 'bg-[#EBF3E8] text-[#1E4620] border-[#B7D7B2]';

            return (
              <div
                key={item.batchId}
                data-expiry-batch={item.batchId}
                className="bg-white rounded-2xl border border-[#E6E1D5] p-5 shadow-xs space-y-4"
              >
                {/* Top Info Bar */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-14 h-14 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] p-1.5 flex items-center justify-center flex-shrink-0">
                      <img
                        src={getProduceImage(item)}
                        alt={item.cropName}
                        onError={(e) => { e.currentTarget.src = resolveCategoryImage(item.category); }}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-[#2D2620] bg-[#FAF7F0] border border-[#E6E1D5] px-2.5 py-0.5 rounded-md">
                          {item.batchId}
                        </span>
                        <h3 className="text-lg font-extrabold text-[#2D2620]">{item.cropName}</h3>
                        <span
                          className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${stStyle.badgeClass}`}
                        >
                          {item.currentState}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${urgencyBadge}`}
                        >
                          <Clock className="w-3 h-3" />
                          {item.urgency} • {formatExactRemaining(item.hoursRemaining)}
                        </span>
                      </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#666057]">
                      <span>Weight: {item.quantity}</span>
                      <span>
                        Intake Timestamp: <strong className="font-mono text-[#2D2620]">{item.intakeAt}</strong>
                      </span>
                      {item.expiresAt && (
                        <span>
                          Expires At: <strong className="font-mono text-[#2D2620]">{item.expiresAt}</strong>
                        </span>
                      )}
                      {item.tempC !== null && item.tempC !== undefined && (
                        <span className="inline-flex items-center gap-1 text-[#3D4E2A] font-bold">
                          <Thermometer className="w-3.5 h-3.5" />
                          {item.tempC.toFixed(1)}°C / {item.humidityPct?.toFixed(0) ?? '—'}% RH
                        </span>
                      )}
                    </div>
                  </div>
                  </div>

                  <div className="text-left lg:text-right">
                    <span className="text-[10px] font-bold uppercase text-[#666057] block">
                      Current On-Chain INR Price
                    </span>
                    <span className="text-xl font-extrabold font-mono text-[#3D4E2A]">
                      {formatInr(activePaise)}
                    </span>
                    {item.totalSpoilageDeductionPaise > 0 && (
                      <span className="text-[11px] font-mono text-red-700 font-bold block">
                        Prior Markdowns: -{formatInr(item.totalSpoilageDeductionPaise)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Shelf-Life Remaining Bar */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-bold text-[#666057]">
                    <span>Shelf-Life Remaining ({item.shelfLifeDays}d window)</span>
                    <span className="font-mono text-[#2D2620]">{item.remainingPct}% remaining</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#FAF7F0] border border-[#E6E1D5] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        item.urgency === 'CRITICAL' || item.urgency === 'EXPIRED'
                          ? 'bg-red-600'
                          : item.urgency === 'WARNING'
                          ? 'bg-amber-500'
                          : 'bg-[#3D4E2A]'
                      }`}
                      style={{ width: `${Math.max(4, item.remainingPct)}%` }}
                    />
                  </div>
                </div>

                {/* Direct Inline Spoilage / Price Markdown Action Bar */}
                <div className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-[#2D2620] flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-700" />
                      Log On-Chain Spoilage Remark & Price Markdown
                    </span>
                    <span className="font-mono text-[11px] text-[#666057]">
                      Preview: {formatInr(activePaise)} →{' '}
                      <strong className="text-red-700">{formatInr(previewAfter)}</strong> (-
                      {formatInr(previewDeduction)})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { label: '-5%', val: '5' },
                      { label: '-15%', val: '15' },
                      { label: '-30%', val: '30' },
                    ].map((btn) => (
                      <button
                        key={btn.val}
                        type="button"
                        onClick={() =>
                          setMarkdownPctByBatch((prev) => ({ ...prev, [item.batchId]: btn.val }))
                        }
                        className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer ${
                          pctStr === btn.val
                            ? 'bg-amber-100 border-amber-400 text-amber-900'
                            : 'bg-white border-[#E6E1D5] text-[#666057]'
                        }`}
                      >
                        {btn.label}
                      </button>
                    ))}
                    <input
                      type="number"
                      step="any"
                      min="0.1"
                      max="100"
                      value={pctStr}
                      onChange={(e) =>
                        setMarkdownPctByBatch((prev) => ({
                          ...prev,
                          [item.batchId]: e.target.value,
                        }))
                      }
                      className="w-20 px-2.5 py-1.5 rounded-xl bg-white border border-[#E6E1D5] font-mono font-bold text-[#2D2620]"
                      placeholder="%"
                    />

                    <input
                      type="text"
                      value={remarkByBatch[item.batchId] || ''}
                      onChange={(e) =>
                        setRemarkByBatch((prev) => ({
                          ...prev,
                          [item.batchId]: e.target.value,
                        }))
                      }
                      placeholder="Enter spoilage/freshness markdown remark..."
                      className="flex-1 min-w-[220px] px-3.5 py-2 rounded-xl bg-white border border-[#E6E1D5] text-[#2D2620] font-medium focus:outline-none focus:border-[#556B2F]"
                    />

                    <button
                      type="button"
                      disabled={submittingBatch === item.batchId}
                      data-spoilage-submit={item.batchId}
                      onClick={() => handleLogSpoilage(item.batchId)}
                      className="px-4 py-2 rounded-xl bg-[#B85C38] hover:bg-[#9E4D1B] text-white font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      {submittingBatch === item.batchId
                        ? 'Recording...'
                        : 'Log Markdown On-Chain'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
