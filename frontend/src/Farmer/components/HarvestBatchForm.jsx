import React, { useState } from 'react';
import { Plus, CheckCircle2, Sprout } from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';

/**
 * Shared harvest batch registration form (wired to POST /api/batches).
 * Used both inside AddStockModal and inline in the rebuilt Orders page.
 */
export const HarvestBatchForm = ({ onSuccess, compact = false }) => {
  const [cropName, setCropName] = useState('');
  const [category, setCategory] = useState('Vegetables');
  const [quantityKg, setQuantityKg] = useState('250');
  const [priceInr, setPriceInr] = useState('7500');
  const [originFarm, setOriginFarm] = useState('Primary Agricultural Plot #1');
  const [shelfLifeDays, setShelfLifeDays] = useState('7');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [createdBatch, setCreatedBatch] = useState(null);

  const parsedQty = parseFloat(quantityKg) || 0;
  const parsedPrice = parseFloat(priceInr) || 0;
  const perKgRate = parsedQty > 0 && parsedPrice > 0 ? (parsedPrice / parsedQty).toFixed(2) : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!cropName.trim() || parsedQty <= 0 || parsedPrice <= 0) {
      setErrorMsg('Enter crop name, positive quantity (kg), and asking price (₹).');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setCreatedBatch(null);

    const payload = {
      crop_name: cropName.trim(),
      origin_farm: originFarm.trim() || 'Primary Agricultural Plot #1',
      harvest_date: new Date().toISOString().split('T')[0],
      category,
      quantity_kg: parsedQty,
      price_inr: parsedPrice,
      shelf_life_days: parseInt(shelfLifeDays, 10) || 7,
    };

    try {
      const res = await fetch(`${API_BASE_URL}/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.detail || 'Failed to register harvest batch on-chain');
      }

      setCreatedBatch(body);
      setCropName('');
      window.dispatchEvent(new CustomEvent('agrichain-data-updated'));
      if (onSuccess) onSuccess(body);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-semibold">
          {errorMsg}
        </div>
      )}

      {createdBatch && (
        <div className="p-3 rounded-xl bg-[#EBF3E8] border border-[#B7D7B2] text-[#1E4620] flex items-center gap-2 font-bold">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-[#3D4E2A]" />
          <span>
            Batch <span className="font-mono">{createdBatch.batch_id}</span> registered on-chain
            {createdBatch.tx_hash ? ` (${createdBatch.tx_hash.slice(0, 10)}...)` : ''}.
          </span>
        </div>
      )}

      <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2'} gap-3`}>
        <div>
          <label className="block font-bold text-[#666057] mb-1">Crop / Produce Name *</label>
          <input
            type="text"
            required
            placeholder="e.g. Heirloom Tomatoes"
            value={cropName}
            onChange={(e) => setCropName(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] text-[#2D2620] font-semibold focus:outline-none focus:border-[#556B2F]"
          />
        </div>

        <div>
          <label className="block font-bold text-[#666057] mb-1">Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] text-[#2D2620] font-semibold focus:outline-none focus:border-[#556B2F]"
          >
            <option value="Vegetables">Vegetables</option>
            <option value="Fruits">Fruits</option>
            <option value="Grains">Grains</option>
            <option value="Spices">Spices</option>
          </select>
        </div>

        <div>
          <label className="block font-bold text-[#666057] mb-1">Origin Farm Plot *</label>
          <input
            type="text"
            required
            value={originFarm}
            onChange={(e) => setOriginFarm(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] text-[#2D2620] font-semibold focus:outline-none focus:border-[#556B2F]"
          />
        </div>

        <div>
          <label className="block font-bold text-[#666057] mb-1">Harvest Weight (kg) *</label>
          <input
            type="number"
            min="1"
            step="1"
            required
            value={quantityKg}
            onChange={(e) => setQuantityKg(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] text-[#2D2620] font-mono font-bold focus:outline-none focus:border-[#556B2F]"
          />
        </div>

        <div>
          <label className="block font-bold text-[#666057] mb-1">
            Farmer Base Asking Price (INR ₹) *
          </label>
          <input
            type="number"
            min="1"
            step="1"
            required
            value={priceInr}
            onChange={(e) => setPriceInr(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] text-[#2D2620] font-mono font-bold focus:outline-none focus:border-[#556B2F]"
          />
        </div>

        <div>
          <label className="block font-bold text-[#666057] mb-1">Shelf Life (Days)</label>
          <input
            type="number"
            min="1"
            max="180"
            value={shelfLifeDays}
            onChange={(e) => setShelfLifeDays(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] text-[#2D2620] font-mono font-bold focus:outline-none focus:border-[#556B2F]"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className="text-[11px] font-semibold text-[#666057] flex items-center gap-1.5">
          <Sprout className="w-3.5 h-3.5 text-[#3D4E2A]" />
          {perKgRate ? `Implied Base Rate: ₹ ${perKgRate} / kg` : 'Anchored on ProductRegistry & CustodyTransfer'}
        </span>

        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2.5 rounded-xl bg-[#3D4E2A] hover:bg-[#2A371B] text-white font-extrabold text-xs flex items-center gap-2 shadow-xs transition-colors cursor-pointer disabled:opacity-60"
        >
          <Plus className="w-4 h-4" />
          <span>{loading ? 'Registering On-Chain...' : 'Register Harvest Batch'}</span>
        </button>
      </div>
    </form>
  );
};
