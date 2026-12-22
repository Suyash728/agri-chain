import React from 'react';
import { LayoutDashboard, Package, AlertTriangle, Wallet, User } from 'lucide-react';

const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'expiry-alerts', label: 'Expiry Alerts', icon: AlertTriangle },
  { id: 'transactions', label: 'Wallet', icon: Wallet },
  { id: 'profile', label: 'Profile', icon: User },
];

export const DarkStoreBottomNav = ({ currentTab, onSelectTab }) => {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-[#3D4E2A] text-white border-t border-[#2A371B] md:hidden shadow-lg px-2 py-1.5 flex justify-around items-center">
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive = currentTab === item.id;

        return (
          <button
            key={item.id}
            onClick={() => onSelectTab(item.id)}
            className={`flex flex-col items-center justify-center px-2.5 py-1.5 rounded-xl transition-all duration-150 ${
              isActive
                ? 'bg-[#2E3A1F] text-white font-semibold shadow-inner'
                : 'text-[#D4DAC5] hover:text-white'
            }`}
          >
            <Icon className="w-5 h-5 mb-0.5" />
            <span className="text-[11px] leading-tight font-medium tracking-tight">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
};
