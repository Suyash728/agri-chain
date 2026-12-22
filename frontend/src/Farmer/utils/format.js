/**
 * Shared Farmer Portal formatting helpers (all money in integer paise -> INR ₹).
 */

export const STATE_STYLES = {
  REGISTERED: {
    label: 'REGISTERED',
    badgeClass: 'bg-[#F4F5E6] text-[#3D4E2A] border-[#C2CBAD]',
    dotClass: 'bg-[#556B2F]',
  },
  IN_TRANSIT: {
    label: 'IN_TRANSIT',
    badgeClass: 'bg-[#FFF3EB] text-[#B85C38] border-[#F4D5C2]',
    dotClass: 'bg-[#B85C38]',
  },
  IN_STORAGE: {
    label: 'IN_STORAGE',
    badgeClass: 'bg-[#EBF3FA] text-[#1D4ED8] border-[#C7DCF5]',
    dotClass: 'bg-[#2563EB]',
  },
  AT_RETAIL: {
    label: 'AT_RETAIL',
    badgeClass: 'bg-[#F4EEF8] text-[#6D28D9] border-[#DEC9F2]',
    dotClass: 'bg-[#7C3AED]',
  },
  SOLD: {
    label: 'SOLD',
    badgeClass: 'bg-[#E8F5E9] text-[#1E7E34] border-[#B7DFBE]',
    dotClass: 'bg-[#1E7E34]',
  },
};

export function getStateStyle(state) {
  const key = String(state || 'REGISTERED').toUpperCase();
  return (
    STATE_STYLES[key] || {
      label: key,
      badgeClass: 'bg-[#FAF7F0] text-[#666057] border-[#E6E1D5]',
      dotClass: 'bg-[#8C8275]',
    }
  );
}

export function formatInr(paise, fallback = '—') {
  if (paise === null || paise === undefined || Number.isNaN(Number(paise))) {
    return fallback;
  }
  const inr = Number(paise) / 100;
  return `₹ ${inr.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatRateInr(paise, qtyKg) {
  if (paise === null || paise === undefined || !qtyKg || Number(qtyKg) <= 0) {
    return '—';
  }
  const perKg = Number(paise) / 100 / Number(qtyKg);
  return `₹ ${perKg.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}/kg`;
}

export function getBatchIdValue(batch) {
  return batch?.batchId || batch?.batch_id || batch?.id || '';
}

export function getBatchCropName(batch) {
  return batch?.cropName || batch?.crop_name || batch?.product || batch?.name || 'Produce Batch';
}

export function getBatchStateValue(batch) {
  return batch?.currentState || batch?.current_state || batch?.state || 'REGISTERED';
}

export function getBatchHarvestDate(batch) {
  const raw = batch?.harvestDate || batch?.harvest_date || batch?.date || '';
  if (!raw) return 'Not recorded';
  return String(raw).slice(0, 10);
}
