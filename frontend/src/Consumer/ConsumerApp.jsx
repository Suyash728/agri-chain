import React, { useState, useEffect, useCallback } from 'react';
import { ConsumerHeader } from './components/ConsumerHeader';
import { ConsumerBottomNav } from './components/ConsumerBottomNav';
import { HomeView } from './Views/HomeView';
import { OriginQRTraceView } from './Views/OriginQRTraceView';
import { ConsumerTransactionsView } from './Views/ConsumerTransactionsView';
import { ProfileView } from './Views/ProfileView';
import { NotificationsModal } from '../Farmer/Modals/NotificationsModal';
import { API_BASE_URL } from '../utils/api';

export function normalizeConsumerTab(tabId) {
  if (!tabId) return 'home';
  if (['products', 'categories', 'favorites', 'cart', 'onboarding', 'home'].includes(tabId)) {
    return 'home';
  }
  if (['journey', 'scan', 'trace', 'origin', 'farm-origin', 'blockchain-verification'].includes(tabId)) {
    return 'journey';
  }
  if (['transactions', 'orders', 'wallet'].includes(tabId)) {
    return 'transactions';
  }
  if (tabId === 'profile') return 'profile';
  return 'home';
}

export const ConsumerApp = ({ onLogout, currentTab = 'home', onSelectTab, initialBatchId = null }) => {
  const [internalView, setInternalView] = useState(initialBatchId ? 'journey' : 'home');
  const activeView = normalizeConsumerTab(onSelectTab ? currentTab : internalView);
  const setActiveView = (view) => {
    const clean = normalizeConsumerTab(view);
    if (onSelectTab) onSelectTab(clean);
    else setInternalView(clean);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const [selectedBatchId, setSelectedBatchId] = useState(initialBatchId || '');
  const [cartItems, setCartItems] = useState([]);
  const [walletBalancePaise, setWalletBalancePaise] = useState(null);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);

  const loadWallet = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/consumer/wallet`);
      if (res.ok) {
        const data = await res.json();
        setWalletBalancePaise(data?.wallet?.balancePaise ?? null);
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    if (initialBatchId) {
      setSelectedBatchId(initialBatchId);
    }
  }, [initialBatchId]);

  useEffect(() => {
    loadWallet();
    const onUpdated = () => loadWallet();
    window.addEventListener('agrichain-data-updated', onUpdated);
    window.addEventListener('agrichain-data-reset', onUpdated);
    return () => {
      window.removeEventListener('agrichain-data-updated', onUpdated);
      window.removeEventListener('agrichain-data-reset', onUpdated);
    };
  }, [loadWallet]);

  const handleOpenTrace = (batchId) => {
    if (batchId) setSelectedBatchId(batchId);
    setActiveView('journey');
  };

  return (
    <div className="min-h-screen w-full bg-[#FAF7F0] flex flex-col">
      <ConsumerHeader
        activeTab={activeView}
        onNavigate={setActiveView}
        cartCount={cartItems.length}
        walletBalancePaise={walletBalancePaise}
        onNotificationClick={() => setIsNotificationsOpen(true)}
      />

      <main className="flex-1 px-4 md:px-8 py-5 pb-24 md:pb-10 max-w-7xl w-full mx-auto">
        {activeView === 'home' && (
          <HomeView
            cartItems={cartItems}
            setCartItems={setCartItems}
            walletBalancePaise={walletBalancePaise}
            onInspectOrigin={handleOpenTrace}
            onOrderCompleted={loadWallet}
          />
        )}

        {activeView === 'journey' && (
          <OriginQRTraceView
            initialBatchId={selectedBatchId}
            onSelectBatchId={setSelectedBatchId}
          />
        )}

        {activeView === 'transactions' && (
          <ConsumerTransactionsView onInspectOrigin={handleOpenTrace} />
        )}

        {activeView === 'profile' && <ProfileView onLogout={onLogout} />}
      </main>

      <ConsumerBottomNav activeTab={activeView} onNavigate={setActiveView} />

      <NotificationsModal
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        role="consumer"
      />
    </div>
  );
};
