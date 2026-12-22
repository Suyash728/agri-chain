import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, Search, AlertTriangle, Check, Package } from 'lucide-react';
import {
  getStateStyle,
  getBatchIdValue,
  getBatchCropName,
  getBatchStateValue,
  getBatchHarvestDate,
} from '../utils/format';

/**
 * Searchable vertical dropdown selector for agricultural batches.
 * Replaces legacy horizontal sliders everywhere in the Farmer portal.
 */
export const BatchDropdownSelector = ({
  batches = [],
  selectedBatchId,
  onSelect,
  label = 'Select Harvest Batch',
  placeholder = 'Choose a batch...',
  emptyText = 'No harvest batches recorded yet.',
  compact = false,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedBatch = useMemo(
    () => batches.find((b) => getBatchIdValue(b) === selectedBatchId) || null,
    [batches, selectedBatchId]
  );

  const filteredBatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return batches;
    return batches.filter((b) => {
      const id = getBatchIdValue(b).toLowerCase();
      const crop = getBatchCropName(b).toLowerCase();
      const state = getBatchStateValue(b).toLowerCase();
      const date = getBatchHarvestDate(b).toLowerCase();
      return id.includes(q) || crop.includes(q) || state.includes(q) || date.includes(q);
    });
  }, [batches, searchQuery]);

  const activeState = getStateStyle(selectedBatch ? getBatchStateValue(selectedBatch) : null);

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {label && (
        <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#666057] mb-1.5">
          {label}
        </label>
      )}

      <button
        type="button"
        data-testid="batch-dropdown-trigger"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        disabled={batches.length === 0}
        className={`w-full flex items-center justify-between gap-3 text-left bg-white border border-[#E6E1D5] hover:border-[#556B2F] rounded-xl transition-colors shadow-xs cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
          compact ? 'px-3.5 py-2.5' : 'px-4 py-3'
        }`}
      >
        {selectedBatch ? (
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="font-mono text-xs font-extrabold text-[#2D2620] bg-[#FAF7F0] border border-[#E6E1D5] px-2 py-0.5 rounded-md">
              {getBatchIdValue(selectedBatch)}
            </span>
            <span className="text-sm font-bold text-[#2D2620] truncate">
              {getBatchCropName(selectedBatch)}
            </span>
            <span className="text-xs text-[#666057] hidden sm:inline">
              • Harvested {getBatchHarvestDate(selectedBatch)}
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full border ${activeState.badgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${activeState.dotClass}`} />
              {activeState.label}
            </span>
            {Boolean(selectedBatch.isSpoiled || selectedBatch.is_spoiled) && (
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                <AlertTriangle className="w-3 h-3" /> Spoiled
              </span>
            )}
          </div>
        ) : (
          <span className="text-sm font-medium text-[#666057]">
            {batches.length === 0 ? emptyText : placeholder}
          </span>
        )}

        <ChevronDown
          className={`w-4 h-4 text-[#666057] flex-shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && batches.length > 0 && (
        <div
          role="listbox"
          data-testid="batch-dropdown-menu"
          className="absolute left-0 right-0 mt-1.5 z-40 bg-white border border-[#E6E1D5] rounded-2xl shadow-xl overflow-hidden"
        >
          {/* Search box */}
          <div className="p-2.5 bg-[#FAF7F0] border-b border-[#E6E1D5]">
            <div className="flex items-center gap-2 bg-white border border-[#E6E1D5] rounded-xl px-3 py-2">
              <Search className="w-3.5 h-3.5 text-[#666057] flex-shrink-0" />
              <input
                type="text"
                data-testid="batch-dropdown-search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Batch ID, crop, date, or state..."
                className="w-full text-xs text-[#2D2620] placeholder-[#8C8275] focus:outline-none bg-transparent"
              />
            </div>
          </div>

          {/* Vertical list (never horizontal) */}
          <div className="max-h-64 overflow-y-auto divide-y divide-[#FAF7F0]">
            {filteredBatches.length === 0 ? (
              <div className="p-4 text-center text-xs text-[#666057]">
                No batches match "{searchQuery}"
              </div>
            ) : (
              filteredBatches.map((batch) => {
                const bId = getBatchIdValue(batch);
                const crop = getBatchCropName(batch);
                const stateVal = getBatchStateValue(batch);
                const dateVal = getBatchHarvestDate(batch);
                const style = getStateStyle(stateVal);
                const isSelected = bId === selectedBatchId;
                const isSpoiled = Boolean(batch.isSpoiled || batch.is_spoiled);

                return (
                  <button
                    key={bId}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-batch-id={bId}
                    onClick={() => {
                      onSelect(bId, batch);
                      setIsOpen(false);
                      setSearchQuery('');
                    }}
                    className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#F4F5E6]' : 'hover:bg-[#FAF7F0]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#FAF7F0] border border-[#E6E1D5] flex items-center justify-center flex-shrink-0 mt-0.5">
                        <Package className="w-4 h-4 text-[#3D4E2A]" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-extrabold text-[#2D2620]">
                            {bId}
                          </span>
                          <span className="text-xs font-bold text-[#3D4E2A] truncate">
                            {crop}
                          </span>
                          {isSpoiled && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.2 rounded-full">
                              Spoilage
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#666057] mt-0.5">
                          Harvest: {dateVal}
                          {batch.quantityKg ? ` • ${Number(batch.quantityKg).toLocaleString('en-IN')} kg` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${style.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${style.dotClass}`} />
                        {style.label}
                      </span>
                      {isSelected && <Check className="w-4 h-4 text-[#3D4E2A]" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
