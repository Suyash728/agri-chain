import React from 'react';
import { Bell, ShoppingBag, Home, QrCode, Wallet, User } from 'lucide-react';
import { useNotificationCount } from '../../utils/useNotificationCount';
import { formatInr } from '../../Farmer/utils/format';

export const ConsumerHeader = ({
  onNotificationClick,
  onNavigate,
  activeTab = 'home',
  cartCount = 0,
  walletBalancePaise = null,
}) => {
  const { count } = useNotificationCount('consumer');

  const navItems = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'journey', label: 'Origin & QR Trace', icon: QrCode },
    { id: 'transactions', label: 'Transactions', icon: Wallet },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <header className="bg-[#FAF7F0] pt-4 pb-3 z-30 border-b border-[#E6E1D5] flex flex-col gap-3 flex-shrink-0">
      <div className="px-4 md:px-8 flex flex-wrap justify-between items-center gap-3 pr-4 md:pr-[470px]">
        <div>
          <span className="text-xs font-extrabold text-[#556B2F] uppercase tracking-wider flex items-center gap-1.5">
            Single-Entity Role • CONSUMER_ROLE
          </span>
          <h2 className="text-xl md:text-2xl font-extrabold text-[#2D2620] leading-tight">
            Consumer Marketplace & Transparency
          </h2>
        </div>

        <div className="flex items-center gap-2.5">
          {walletBalancePaise !== null && walletBalancePaise !== undefined && (
            <div className="px-3 py-1.5 rounded-xl bg-white border border-[#E6E1D5] text-xs shadow-xs">
              <span className="text-[#666057] font-bold mr-1">INR Wallet:</span>
              <span className="font-mono font-extrabold text-[#3D4E2A]">
                {formatInr(walletBalancePaise)}
              </span>
            </div>
          )}

          {cartCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigate && onNavigate('home')}
              className="relative px-3 py-1.5 rounded-xl bg-[#3D4E2A] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Cart ({cartCount})</span>
            </button>
          )}

          {onNotificationClick && (
            <button
              type="button"
              onClick={onNotificationClick}
              className="relative w-9 h-9 rounded-full bg-white border border-[#E6E1D5] flex items-center justify-center text-[#2D2620] shadow-xs hover:bg-[#F4F5E6] cursor-pointer"
              title="Notifications"
            >
              <Bell className="w-4 h-4 text-[#3D4E2A]" />
              {count > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#3D4E2A] text-white text-[10px] font-extrabold flex items-center justify-center border border-white">
                  {count}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Desktop 4-tab Consumer Bar (No duplicate Products / No address switcher) */}
      <nav className="hidden md:flex px-4 md:px-8 items-center gap-2">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate && onNavigate(item.id)}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#3D4E2A] text-white shadow-xs'
                  : 'bg-white text-[#2D2620] border border-[#E6E1D5] hover:bg-[#F4F5E6]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
};
