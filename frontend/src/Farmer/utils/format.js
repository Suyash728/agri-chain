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

export const CATEGORY_META = [
  { id: 'fruits', name: 'Fruits', image: '/images/fruits_ref.png' },
  { id: 'vegetables', name: 'Vegetables', image: '/images/vegetables_ref.png' },
  { id: 'grains', name: 'Grains', image: '/images/grains_ref.png' },
  { id: 'pulses', name: 'Pulses & Legumes', image: '/images/pulses_ref.png' },
  { id: 'spices', name: 'Spices', image: '/images/spices_ref.png' },
  { id: 'dryfruits', name: 'Dry Fruits & Nuts', image: '/images/dryfruits_ref.png' },
];

export function resolveCategoryImage(category) {
  const cat = String(category || '').toLowerCase();
  if (cat.includes('fruit') && !cat.includes('dry')) return '/images/fruits_ref.png';
  if (cat.includes('veg')) return '/images/vegetables_ref.png';
  if (cat.includes('grain')) return '/images/grains_ref.png';
  if (cat.includes('pulse') || cat.includes('legume')) return '/images/pulses_ref.png';
  if (cat.includes('spice')) return '/images/spices_ref.png';
  if (cat.includes('dry') || cat.includes('nut')) return '/images/dryfruits_ref.png';
  return '/images/vegetables_ref.png';
}

export function getProduceImage(item) {
  if (item?.image) return item.image;
  if (item?.icon && String(item.icon).startsWith('/')) return item.icon;
  const cn = String(
    item?.cropName || item?.crop_name || item?.product || item?.name || ''
  ).toLowerCase();
  const map = [
    ['tomato', '/images/tomato_only.png'],
    ['potato', '/images/potato_only.png'],
    ['mango', '/images/mango_only.png'],
    ['banana', '/images/banana_only.png'],
    ['apple', '/images/apple.png'],
    ['turmeric', '/images/turmeric_only.png'],
    ['chilli', '/images/chilli_only.png'],
    ['chili', '/images/chilli_only.png'],
    ['wheat', '/images/wheat_only.png'],
    ['sharbati', '/images/wheat_only.png'],
    ['rice', '/images/rice_only.png'],
    ['basmati', '/images/rice_only.png'],
    ['chickpea', '/images/chickpea_only.png'],
    ['moong', '/images/greengram_only.png'],
    ['toor', '/images/toor_dal.png'],
    ['cashew', '/images/cashew_only.png'],
    ['almond', '/images/almond_only.png'],
  ];
  for (const [k, img] of map) {
    if (cn.includes(k)) return img;
  }
  return resolveCategoryImage(item?.category);
}
