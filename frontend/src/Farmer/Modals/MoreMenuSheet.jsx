import React from 'react';
import { Truck, Wallet, User, LogOut, X } from 'lucide-react';

export const MoreMenuSheet = ({ isOpen, onClose, onSelectTab, onLogout }) => {
  if (!isOpen) return null;

  const moreItems = [
    {
      id: 'traceability',
      label: 'Traceability',
      icon: Truck,
      desc: 'Batch waterfall, spoilage remarks & QR passport',
    },
    {
      id: 'transactions',
      label: 'Transactions',
      icon: Wallet,
      desc: 'INR wallet balance & smart contract receipts',
    },
    {
      id: 'profile',
      label: 'Profile',
      icon: User,
      desc: 'Farmer entity identity & wallet address',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-[#E6E1D5] shadow-2xl overflow-hidden flex flex-col">
        <div className="p-4 bg-[#FAF7F0] border-b border-[#E6E1D5] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-[#3D4E2A]" />
            <h3 className="text-base font-extrabold text-[#2D2620]">Farmer Navigation</h3>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white border border-[#E6E1D5] flex items-center justify-center text-[#666057] hover:text-[#2D2620] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2">
          {moreItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onSelectTab(item.id);
                  onClose();
                }}
                className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-[#FAF7F0] hover:bg-[#F4F5E6] border border-[#E6E1D5] text-left transition-colors cursor-pointer"
              >
                <div className="w-9 h-9 rounded-lg bg-[#3D4E2A] text-white flex items-center justify-center flex-shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-extrabold text-[#2D2620]">{item.label}</div>
                  <div className="text-xs text-[#666057]">{item.desc}</div>
                </div>
              </button>
            );
          })}

          <button
            onClick={() => {
              onClose();
              if (onLogout) onLogout();
            }}
            className="w-full mt-2 py-3 rounded-xl bg-[#B85C38] hover:bg-[#9E4D1B] text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </div>
    </div>
  );
};
