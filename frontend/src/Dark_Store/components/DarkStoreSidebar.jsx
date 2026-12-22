import React from 'react';
import {
  LayoutDashboard,
  Package,
  AlertTriangle,
  Wallet,
  User,
  LogOut,
} from 'lucide-react';

export const darkStoreNavItems = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'inventory', label: 'Inventory & Intake', icon: Package },
  { id: 'expiry-alerts', label: 'Expiry Alerts', icon: AlertTriangle },
  { id: 'transactions', label: 'Transactions', icon: Wallet },
  { id: 'profile', label: 'Profile', icon: User },
];

export const DarkStoreSidebar = ({ currentTab, onSelectTab, onLogout }) => {
  return (
    <aside className="w-64 bg-[#C2CBAD] min-h-screen flex flex-col justify-between border-r border-[#B5BEA3] fixed left-0 top-0 bottom-0 z-30 hidden md:flex select-none overflow-hidden text-[#2E3A1F]">
      <div className="p-4 sm:p-5 flex flex-col gap-3 overflow-y-auto relative z-10 [ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="px-2 pt-1 mb-2 flex flex-col gap-1">
          <img
            src="/images/agrichain_logo_clean.png"
            alt="AgriChain Logo"
            className="w-36 h-auto object-contain mix-blend-multiply"
          />
          <span className="text-xs font-black text-[#2E3A1F] tracking-widest uppercase pl-0.5">
            Dark Store Manager
          </span>
        </div>

        <nav className="flex flex-col gap-1.5">
          {darkStoreNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;

            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`flex items-center gap-3.5 px-4 py-2.5 rounded-xl font-semibold text-sm transition-all duration-150 cursor-pointer ${
                  isActive
                    ? 'bg-[#3D4E2A] text-white shadow-sm font-bold'
                    : 'text-[#3B3028] hover:bg-[#B5BEA3]/70 hover:text-[#2E3A1F]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 flex-shrink-0 ${
                    isActive ? 'text-white' : 'text-[#3D4E2A]'
                  }`}
                />
                <span className="text-left leading-tight">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="relative w-full mt-auto z-10 flex flex-col justify-end overflow-hidden bg-[#C2CBAD]">
        <div className="w-full relative pointer-events-none">
          <img
            src="/images/darkstore_sidebar_artwork.png"
            alt="Dark Store Building Landscape"
            className="w-full h-auto object-contain block"
          />
        </div>
        <div className="absolute top-0 left-0 right-0 h-10 bg-gradient-to-b from-[#C2CBAD] via-[#C2CBAD]/50 to-transparent pointer-events-none z-10" />
        <div className="p-4 absolute bottom-0 left-0 right-0 z-20">
          <button
            onClick={onLogout}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs text-white bg-[#3D4E2A] hover:bg-[#2A371B] transition-colors w-full shadow-md cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-white" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
