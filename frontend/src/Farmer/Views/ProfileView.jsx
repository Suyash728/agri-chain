import React, { useState, useEffect } from 'react';
import { ArrowLeft, User, ShieldCheck, Wallet, LogOut, CheckCircle2, IndianRupee } from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { formatInr } from '../utils/format';

export const ProfileView = ({ onBack, onLogout }) => {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${API_BASE_URL}/farmer/profile`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setProfile(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const displayName = profile?.displayName || profile?.name || 'Farmer';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between bg-white p-4 rounded-2xl border border-[#E6E1D5] shadow-xs">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="w-9 h-9 rounded-full bg-[#FAF7F0] flex items-center justify-center text-[#3B3028] hover:bg-[#E6E1D5] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#2D2620]">
              Farmer Identity & Wallet Profile
            </h1>
            <p className="text-xs text-[#666057]">Single-entity on-chain agricultural producer role</p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-[#E6E1D5] p-5 sm:p-6 space-y-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#FAF7F0] p-4 rounded-2xl border border-[#E6E1D5]">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[#3D4E2A] text-white flex items-center justify-center text-lg font-extrabold shadow-xs">
              FR
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-[#2D2620]">{displayName}</h2>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#3D4E2A] bg-[#F4F5E6] border border-[#C2CBAD] px-2.5 py-0.5 rounded-full mt-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {profile?.onchainRole || 'FARMER_ROLE'}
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
              Entity Registration
            </h3>
            <div className="flex justify-between items-center">
              <span className="text-[#666057] font-semibold flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-[#556B2F]" /> Role Entity
              </span>
              <span className="font-bold text-[#2D2620]">{displayName}</span>
            </div>
            <div className="flex justify-between items-center border-t border-[#E6E1D5] pt-2.5">
              <span className="text-[#666057] font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#556B2F]" /> Verification Status
              </span>
              <span className="font-bold text-[#3D4E2A]">
                {profile?.verified !== false ? 'On-Chain Verified' : 'Pending'}
              </span>
            </div>
          </div>

          <div className="bg-[#FAF7F0] rounded-2xl p-4 border border-[#E6E1D5] space-y-3">
            <h3 className="font-extrabold uppercase tracking-wider text-[#666057] text-[11px]">
              Blockchain Account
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
          onClick={onLogout}
          className="w-full py-3 bg-[#B85C38] hover:bg-[#9E4D1B] text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-white" />
          <span>Logout / Switch Portal</span>
        </button>
      </div>
    </div>
  );
};
