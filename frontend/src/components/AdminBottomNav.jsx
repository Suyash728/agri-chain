import React from 'react';
import { adminNavItems } from './AdminSidebar';

export const AdminBottomNav = ({ currentTab = 'explorer', onSelectTab }) => {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-[#3D4E2A] text-white border-t border-[#2A371B] md:hidden shadow-lg px-2 py-1.5 flex justify-around items-center">
      {adminNavItems.map((item) => {
        const Icon = item.icon;
        const isActive = currentTab === item.id;
        return (
          <button
            key={item.id}
            onClick={() => onSelectTab && onSelectTab(item.id)}
            className={`flex flex-col items-center justify-center px-3 py-1.5 rounded-xl transition-all duration-150 ${
              isActive ? 'bg-[#2E3A1F] text-white font-semibold shadow-inner' : 'text-[#D4DAC5] hover:text-white'
            }`}
          >
            <Icon className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] leading-tight font-medium">{item.label.split(' ')[0]}</span>
          </button>
        );
      })}
    </nav>
  );
};
