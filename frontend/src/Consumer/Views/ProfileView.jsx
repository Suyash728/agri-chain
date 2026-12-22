import React, { useState, useEffect } from 'react';
import { ShoppingBag, ShieldCheck, Wallet, LogOut, CheckCircle2, IndianRupee } from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { formatInr } from '../../Farmer/utils/format';

export const ProfileView = ({ onLogout }) => {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${API_BASE_URL}/consumer/profile`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setProfile(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const displayName = profile?.displayName || profile?.name || 'Consumer';

  return (
    <div className="max-w-3xl mx-auto space-y-5 animate-fade-in">
      <div className="bg-white rounded-3xl border border-[#E6E1D5] p-5 sm:p-6 space-y-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#FAF7F0] p-4 rounded-2xl border border-[#E6E1D5]">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[#3D4E2A] text-white flex items-center justify-center shadow-xs">
              <ShoppingBag className="w-7 h-7" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-[#2D2620]">{displayName}</h2>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#3D4E2A] bg-[#F4F5E6] border border-[#C2CBAD] px-2.5 py-0.5 rounded-full mt-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                CONSUMER_ROLE
              </span>
            </div>
          </div>

          <div className="bg-white border border-[#E6E1D5] rounded-2xl px-4 py-2.5 text-right">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#666057] block">
              On-Chain INR Wallet
            </span>
            <span className="text-lg font-extrabold text-[#3D4E2A] font-mono flex items-center justify-end gap-1">
              <IndianRupee className="w-4 h-4" />
              {loading ? 'Loading...' : formatInr(profile?.balancePaise ?? 0).replace('₹ ', '')}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="bg-[#FAF7F0] rounded-2xl p-4 border border-[#E6E1D5] space-y-3">
            <h3 className="font-extrabold uppercase tracking-wider text-[#666057] text-[11px]">
              Entity Authorization
            </h3>
            <div className="flex justify-between items-center">
              <span className="text-[#666057] font-semibold">Single Consumer Account</span>
              <span className="font-bold text-[#2D2620]">{displayName}</span>
            </div>
            <div className="flex justify-between items-center border-t border-[#E6E1D5] pt-2.5">
              <span className="text-[#666057] font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#556B2F]" /> Smart Contract Scope
              </span>
              <span className="font-bold text-[#3D4E2A]">Retail Checkout & Delivery Spoilage</span>
            </div>
          </div>

          <div className="bg-[#FAF7F0] rounded-2xl p-4 border border-[#E6E1D5] space-y-3">
            <h3 className="font-extrabold uppercase tracking-wider text-[#666057] text-[11px]">
              Blockchain Signer Account
            </h3>
            <div className="space-y-1">
              <span className="text-[#666057] font-semibold flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-[#556B2F]" /> Signer Address
              </span>
              <div className="font-mono text-[11px] font-bold text-[#2D2620] bg-white border border-[#E6E1D5] rounded-xl px-3 py-2 break-all">
                {profile?.walletAddress || 'Connected via active EVM node'}
              </div>
            </div>
          </div>
        </div>

        <button
          onClick={() => onLogout && onLogout()}
          className="w-full py-3 bg-[#B85C38] hover:bg-[#9E4D1B] text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-white" />
          <span>Logout / Switch Portal</span>
        </button>
      </div>
    </div>
  );
};
