import React from 'react';
import { Bell, Store } from 'lucide-react';
import { useNotificationCount } from '../../utils/useNotificationCount';
import { formatInr } from '../../Farmer/utils/format';

export const DarkStoreHeader = ({
  title = 'Dark Store Manager Portal',
  subtitle = 'Single-entity dark store intake, expiry control, retail listing & INR ledger',
  walletBalancePaise = null,
  onOpenNotifications,
}) => {
  const { count } = useNotificationCount('darkstore');

  return (
    <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pt-1">
      <div>
        <span className="text-xs font-extrabold text-[#556B2F] uppercase tracking-wider flex items-center gap-1.5 mb-0.5">
          <Store className="w-3.5 h-3.5" />
          Single-Entity Role • RETAILER_ROLE
        </span>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#2D2620] tracking-tight">
          {title}
        </h1>
        <p className="text-xs sm:text-sm text-[#666057] mt-1 font-medium">{subtitle}</p>
      </div>

      <div className="flex items-center gap-3 self-start sm:self-auto">
        {walletBalancePaise !== null && walletBalancePaise !== undefined && (
          <div className="px-3.5 py-2 rounded-xl bg-white border border-[#E6E1D5] text-xs shadow-xs">
            <span className="text-[#666057] font-bold mr-1.5">INR Wallet:</span>
            <span className="font-mono font-extrabold text-[#3D4E2A]">
              {formatInr(walletBalancePaise)}
            </span>
          </div>
        )}

        {onOpenNotifications && (
          <button
            type="button"
            onClick={onOpenNotifications}
            className="relative w-10 h-10 rounded-full bg-white border border-[#E6E1D5] flex items-center justify-center text-[#2D2620] hover:bg-[#FAF7F0] transition-colors shadow-xs cursor-pointer"
            title="Notifications"
          >
            <Bell className="w-5 h-5 text-[#3D4E2A]" />
            {count > 0 && (
              <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#3D4E2A] text-white text-[11px] font-bold flex items-center justify-center shadow">
                {count}
              </span>
            )}
          </button>
        )}
      </div>
    </header>
  );
};
