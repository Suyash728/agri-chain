import React from 'react';
import { Blocks, FileCode2, DatabaseZap, ShieldCheck, LogOut } from 'lucide-react';

export const adminNavItems = [
  { id: 'explorer', label: 'Blockchain Explorer', icon: Blocks },
  { id: 'contracts', label: 'Contracts & Visualizer', icon: FileCode2 },
  { id: 'seed-reset', label: 'Seed & Full Reset', icon: DatabaseZap },
];

export const AdminSidebar = ({ currentTab = 'explorer', onSelectTab, onLogout }) => {
  return (
    <aside className="w-64 bg-[#C2CBAD] min-h-screen flex flex-col justify-between border-r border-[#B5BEA3] fixed left-0 top-0 bottom-0 z-30 hidden md:flex select-none overflow-hidden text-[#2E3A1F]">
      <div className="p-4 sm:p-5 flex flex-col gap-3 overflow-y-auto relative z-10">
        <div className="px-2 pt-1 mb-1 flex flex-col gap-1">
          <img
            src="/images/agrichain_logo_clean.png"
            alt="AgriChain Logo"
            className="w-36 h-auto object-contain mix-blend-multiply"
          />
          <span className="text-xs font-black text-[#2E3A1F] tracking-widest uppercase pl-0.5">
            Admin Explorer
          </span>
        </div>

        <nav className="flex flex-col gap-1.5">
          {adminNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab && onSelectTab(item.id)}
                className={`flex items-center gap-3 px-4 py-2.5 rounded-xl font-semibold text-sm transition-all duration-150 cursor-pointer ${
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

      <div className="p-4 relative z-20 mt-auto bg-[#B5BEA3]/40 border-t border-[#B5BEA3]">
        <div className="bg-[#FAF7F0] p-3 rounded-xl border border-[#E6E1D5] mb-3 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-[#2D2620] mb-0.5">
            <ShieldCheck className="w-4 h-4 text-[#3D4E2A]" />
            <span>Single-Entity Admin</span>
          </div>
          <p className="text-[10px] text-[#666057]">
            Live EVM RPC inspector, Solidity 0.8.28 state & on-chain seeding.
          </p>
        </div>

        <button
          onClick={onLogout}
          className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs text-white bg-[#3D4E2A] hover:bg-[#2A371B] transition-colors w-full shadow-md cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-white" />
          <span>Logout</span>
        </button>
      </div>
    </aside>
  );
};
