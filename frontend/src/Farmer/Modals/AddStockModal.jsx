import React from 'react';
import { X, Sprout } from 'lucide-react';
import { HarvestBatchForm } from '../components/HarvestBatchForm';

export const AddStockModal = ({ isOpen, onClose, onAddStock }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
      <div className="w-full max-w-xl bg-white rounded-2xl border border-[#E6E1D5] shadow-2xl overflow-hidden flex flex-col">
        <div className="p-4 bg-[#FAF7F0] border-b border-[#E6E1D5] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sprout className="w-5 h-5 text-[#3D4E2A]" />
            <h3 className="text-base font-extrabold text-[#2D2620]">
              Register New Harvest Batch
            </h3>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white border border-[#E6E1D5] flex items-center justify-center text-[#666057] hover:text-[#2D2620] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5">
          <HarvestBatchForm
            onSuccess={(registered) => {
              if (onAddStock) onAddStock(registered);
              setTimeout(() => onClose(), 500);
            }}
          />
        </div>
      </div>
    </div>
  );
};
