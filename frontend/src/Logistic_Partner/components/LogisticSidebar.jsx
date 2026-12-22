import React from 'react';
import { LayoutDashboard, Truck, Wallet, User, LogOut } from 'lucide-react';

export const logisticNavItems = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'custody', label: 'Transit & Custody', icon: Truck },
  { id: 'transactions', label: 'Transactions', icon: Wallet },
  { id: 'profile', label: 'Profile', icon: User },
];

export const LogisticSidebar = ({ currentTab, onSelectTab, onLogout }) => {
  return (
    <aside className="w-64 bg-[#C2CBAD] min-h-screen flex flex-col justify-between border-r border-[#B5BEA3] fixed left-0 top-0 bottom-0 z-30 hidden md:flex select-none overflow-hidden text-[#2E3A1F]">
      <div className="p-4 sm:p-5 flex flex-col gap-3 overflow-y-auto relative z-10">
        <div className="px-2 pt-1 mb-2 flex flex-col gap-1">
          <img
            src="/images/agrichain_logo_clean.png"
            alt="AgriChain Logo"
            className="w-36 h-auto object-contain mix-blend-multiply"
          />
          <span className="text-xs font-black text-[#2E3A1F] tracking-widest uppercase pl-0.5">
            Logistics Manager
          </span>
        </div>

        <nav className="flex flex-col gap-1.5">
          {logisticNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`flex items-center gap-3.5 px-4 py-2.5 rounded-xl font-semibold text-sm transition-all duration-150 cursor-pointer ${
                  isActive
                    ? 'bg-[#354424] text-white shadow-sm font-bold'
                    : 'text-[#3B3028] hover:bg-[#B5BEA3]/70 hover:text-[#2E3A1F]'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-[#354424]'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="relative w-full mt-auto z-10 flex flex-col justify-end h-72 overflow-hidden bg-[#C2CBAD]">
        <div className="absolute inset-0 pointer-events-none">
          <img
            src="/images/logistics_sidebar_user_seamless.png"
            alt="AgriChain Logistics"
            className="w-full h-full object-cover object-bottom"
          />
        </div>
        <div className="absolute top-0 left-0 right-0 h-10 bg-gradient-to-b from-[#C2CBAD] via-[#C2CBAD]/50 to-transparent pointer-events-none z-10" />
        <div className="p-4 relative z-20 mt-auto">
          <button
            onClick={onLogout}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs text-white bg-[#354424] hover:bg-[#263218] transition-colors w-full shadow-md cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-white" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
