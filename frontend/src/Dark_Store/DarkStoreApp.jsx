import React, { useState } from 'react';
import { DarkStoreSidebar } from './components/DarkStoreSidebar';
import { DarkStoreBottomNav } from './components/DarkStoreBottomNav';
import { DarkStoreDashboardView } from './Views/DarkStoreDashboardView';
import { DarkStoreInventoryView } from './Views/DarkStoreInventoryView';
import { DarkStoreExpiryAlertsView } from './Views/DarkStoreExpiryAlertsView';
import { DarkStoreTransactionsView } from './Views/DarkStoreTransactionsView';
import { DarkStoreProfileView } from './Views/DarkStoreProfileView';
import { NotificationsModal } from '../Farmer/Modals/NotificationsModal';
import { storageSet } from '../utils/storage';

export function normalizeDarkStoreTab(tabId) {
  if (!tabId) return 'dashboard';
  if (['incoming-deliveries', 'inbound', 'products', 'fulfillment', 'dispatch', 'inventory'].includes(tabId)) {
    return 'inventory';
  }
  if (['expiry-alerts', 'expiry'].includes(tabId)) {
    return 'expiry-alerts';
  }
  if (['transactions', 'revenue', 'sales', 'analytics', 'earnings'].includes(tabId)) {
    return 'transactions';
  }
  if (tabId === 'profile') return 'profile';
  return 'dashboard';
}

export const DarkStoreApp = ({ currentTab, onSelectTab, onLogout }) => {
  const [internalTab, setInternalTab] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('role') === 'darkstore' && params.get('tab')) {
        return normalizeDarkStoreTab(params.get('tab'));
      }
      return normalizeDarkStoreTab(localStorage.getItem('agrichain_darkstore_tab'));
    } catch {
      return 'dashboard';
    }
  });

  const darkStoreTab = normalizeDarkStoreTab(currentTab !== undefined ? currentTab : internalTab);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);

  const handleSelectTab = (tabId) => {
    const clean = normalizeDarkStoreTab(tabId);
    if (onSelectTab) {
      onSelectTab(clean);
    } else {
      setInternalTab(clean);
    }
    storageSet('agrichain_darkstore_tab', clean);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <DarkStoreSidebar
        currentTab={darkStoreTab}
        onSelectTab={handleSelectTab}
        onLogout={onLogout}
      />

      <main className="min-w-0 flex-1 md:ml-64 w-full md:w-[calc(100%-16rem)] px-4 sm:px-6 lg:px-8 pb-24 md:pb-8 pt-4 sm:pt-6">
        {darkStoreTab === 'dashboard' && (
          <DarkStoreDashboardView
            onSelectTab={handleSelectTab}
            onOpenNotifications={() => setIsNotificationsOpen(true)}
          />
        )}

        {darkStoreTab === 'inventory' && (
          <DarkStoreInventoryView
            onBack={() => handleSelectTab('dashboard')}
            onOpenNotifications={() => setIsNotificationsOpen(true)}
          />
        )}

        {darkStoreTab === 'expiry-alerts' && (
          <DarkStoreExpiryAlertsView
            onBack={() => handleSelectTab('dashboard')}
            onOpenNotifications={() => setIsNotificationsOpen(true)}
          />
        )}

        {darkStoreTab === 'transactions' && (
          <DarkStoreTransactionsView
            onBack={() => handleSelectTab('dashboard')}
            onOpenNotifications={() => setIsNotificationsOpen(true)}
          />
        )}

        {darkStoreTab === 'profile' && (
          <DarkStoreProfileView
            onBack={() => handleSelectTab('dashboard')}
            onLogout={onLogout}
          />
        )}
      </main>

      <DarkStoreBottomNav currentTab={darkStoreTab} onSelectTab={handleSelectTab} />

      <NotificationsModal
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        role="darkstore"
      />
    </>
  );
};
