import React from 'react';
import { Home, QrCode, Wallet, User } from 'lucide-react';

const navItems = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'journey', label: 'Origin & QR', icon: QrCode },
  { id: 'transactions', label: 'Wallet', icon: Wallet },
  { id: 'profile', label: 'Profile', icon: User },
];

export const ConsumerBottomNav = ({ activeTab, onNavigate }) => {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-[#3D4E2A] text-white border-t border-[#2A371B] md:hidden shadow-lg px-2 py-1.5 flex justify-around items-center">
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive = activeTab === item.id;
        return (
          <button
            key={item.id}
            onClick={() => onNavigate && onNavigate(item.id)}
            className={`flex flex-col items-center justify-center px-3 py-1.5 rounded-xl transition-all duration-150 ${
              isActive
                ? 'bg-[#2E3A1F] text-white font-semibold shadow-inner'
                : 'text-[#D4DAC5] hover:text-white'
            }`}
          >
            <Icon className="w-5 h-5 mb-0.5" />
            <span className="text-[11px] leading-tight font-medium">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
