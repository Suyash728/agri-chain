import { API_BASE_URL } from './utils/api';
import React, { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, ArrowRight, Bell, AlertTriangle, IndianRupee, Wallet } from 'lucide-react';
import { useNotificationCount } from './utils/useNotificationCount';
import { Sidebar as FarmerSidebar } from './Farmer/components/Sidebar';
import { BottomNav as FarmerBottomNav } from './Farmer/components/BottomNav';
import { Header as FarmerHeader } from './Farmer/components/Header';
import { KPICards as FarmerKPICards } from './Farmer/components/KPICards';
import { CropOverview as FarmerCropOverview } from './Farmer/components/CropOverview';
import { RecentActivity as FarmerRecentActivity } from './Farmer/components/RecentActivity';

import { BatchDropdownSelector as FarmerBatchDropdownSelector } from './Farmer/components/BatchDropdownSelector';
import { formatInr as formatFarmerInr } from './Farmer/utils/format';

// Farmer Views
import { MyCropsView } from './Farmer/Views/MyCropsView';
import { CropDetailsView } from './Farmer/Views/CropDetailsView';
import { InventoryView as FarmerInventoryView } from './Farmer/Views/InventoryView';
import { OrdersView as FarmerOrdersView } from './Farmer/Views/OrdersView';
import { TraceabilityView as FarmerTraceabilityView } from './Farmer/Views/TraceabilityView';
import { TransactionsView as FarmerTransactionsView } from './Farmer/Views/TransactionsView';
import { ProfileView as FarmerProfileView } from './Farmer/Views/ProfileView';

// Farmer Modals
import { MoreMenuSheet } from './Farmer/Modals/MoreMenuSheet';
import { AddStockModal } from './Farmer/Modals/AddStockModal';
import { ViewJourneyModal } from './Farmer/Modals/ViewJourneyModal';
import { NotificationsModal } from './Farmer/Modals/NotificationsModal';

// Logistics Manager Portal Components & Views (Clean-Slate Stage 2)
import { LogisticSidebar } from './Logistic_Partner/components/LogisticSidebar';
import { LogisticBottomNav } from './Logistic_Partner/components/LogisticBottomNav';
import { LogisticOverviewView } from './Logistic_Partner/Views/LogisticOverviewView';
import { TransitCustodyView } from './Logistic_Partner/Views/TransitCustodyView';
import { TransactionsView as LogisticTransactionsView } from './Logistic_Partner/Views/TransactionsView';
import { LogisticProfileView } from './Logistic_Partner/Views/LogisticProfileView';

// Dark Store Portal
import { DarkStoreApp } from './Dark_Store/DarkStoreApp';

// Consumer Portal
import { ConsumerApp } from './Consumer/ConsumerApp';

// Admin Portal
import { AdminPortalView } from './components/AdminPortalView';
import { AdminSidebar } from './components/AdminSidebar';
import { AdminBottomNav } from './components/AdminBottomNav';

// Web3 Wallet
import { WalletProvider, WalletConnect } from './components/WalletConnect';
import { LoginModal } from './components/LoginModal';
import { SplashScreen } from './components/SplashScreen';
import { storageGet, storageRemove, storageSet } from './utils/storage';

export default function App() {
  // Read URL query parameters and localStorage to initialize state
  const getInitialState = () => {
    if (typeof window === 'undefined') {
      return { 
        role: 'farmer', 
        tab: 'dashboard', 
        batch: null,
        farmerTab: 'dashboard',
        logisticTab: 'overview',
        darkStoreTab: 'dashboard',
        consumerTab: 'home',
        adminTab: 'explorer'
      };
    }
    try {
      const params = new URLSearchParams(window.location.search);
      const pathname = window.location.pathname || '/';
      const urlRole = params.get('role');
      const urlTab = params.get('tab');
      const urlBatch = params.get('batch');
      const isConsumerTraceRoute = pathname.startsWith('/consumer/trace');

      const validRoles = ['farmer', 'logistics', 'darkstore', 'consumer', 'admin'];
      let role = isConsumerTraceRoute ? 'consumer' : 'farmer';
      if (!isConsumerTraceRoute && urlRole && validRoles.includes(urlRole.toLowerCase())) {
        role = urlRole.toLowerCase();
      }

      const normalizeFarmerTab = (tab) => {
        if (tab === 'earnings') return 'transactions';
        if (tab === 'shipments') return 'traceability';
        if (tab === 'ai-trust') return 'dashboard';
        return tab;
      };

      const normalizeLogisticsTab = (tab) => {
        if (['dashboard', 'shipment-tracking', 'transportation', 'ai-trust'].includes(tab)) {
          return 'overview';
        }
        if (
          ['available-produce', 'procurement-orders', 'inventory', 'storage', 'traceability'].includes(
            tab
          )
        ) {
          return 'custody';
        }
        return ['overview', 'custody', 'transactions', 'profile'].includes(tab) ? tab : 'overview';
      };

      const normalizeDarkStoreTab = (tab) => {
        if (['incoming-deliveries', 'inbound', 'products', 'fulfillment', 'dispatch', 'inventory'].includes(tab)) {
          return 'inventory';
        }
        if (['expiry-alerts', 'expiry'].includes(tab)) return 'expiry-alerts';
        if (['transactions', 'revenue', 'sales', 'analytics', 'earnings'].includes(tab)) {
          return 'transactions';
        }
        return ['dashboard', 'inventory', 'expiry-alerts', 'transactions', 'profile'].includes(tab)
          ? tab
          : 'dashboard';
      };

      const normalizeConsumerTab = (tab) => {
        if (['products', 'categories', 'favorites', 'cart', 'onboarding', 'home'].includes(tab)) {
          return 'home';
        }
        if (['journey', 'scan', 'trace', 'origin', 'farm-origin', 'blockchain-verification'].includes(tab)) {
          return 'journey';
        }
        if (['transactions', 'orders', 'wallet'].includes(tab)) {
          return 'transactions';
        }
        return tab === 'profile' ? 'profile' : 'home';
      };

      const normalizeAdminTab = (tab) => {
        if (['contracts', 'circuit-breakers', 'roles'].includes(tab)) return 'contracts';
        if (['seed-reset', 'maintenance'].includes(tab)) return 'seed-reset';
        return ['explorer', 'contracts', 'seed-reset'].includes(tab) ? tab : 'explorer';
      };

      const getSavedTab = (r, defaultTab) => {
        if (r === 'consumer' && isConsumerTraceRoute) {
          return 'journey';
        }
        if (urlRole && urlRole.toLowerCase() === r && urlTab) {
          if (r === 'farmer') return normalizeFarmerTab(urlTab);
          if (r === 'logistics') return normalizeLogisticsTab(urlTab);
          if (r === 'darkstore') return normalizeDarkStoreTab(urlTab);
          if (r === 'consumer') return normalizeConsumerTab(urlTab);
          if (r === 'admin') return normalizeAdminTab(urlTab);
          return urlTab;
        }
        const s = storageGet(`agrichain_${r}_tab`);
        if (s) {
          if (r === 'farmer') return normalizeFarmerTab(s);
          if (r === 'logistics') return normalizeLogisticsTab(s);
          if (r === 'darkstore') return normalizeDarkStoreTab(s);
          if (r === 'consumer') return normalizeConsumerTab(s);
          if (r === 'admin') return normalizeAdminTab(s);
          return s;
        }
        if (r === 'logistics') {
          const alt = storageGet('agrichain_logistic_tab');
          if (alt) return normalizeLogisticsTab(alt);
        }
        return defaultTab;
      };

      const farmerTab = getSavedTab('farmer', 'dashboard');
      const logisticTab = getSavedTab('logistics', 'overview');
      const darkStoreTab = getSavedTab('darkstore', 'dashboard');
      const consumerTab = getSavedTab('consumer', urlBatch ? 'journey' : 'home');
      const adminTab = getSavedTab('admin', 'explorer');

      let currentTab = farmerTab;
      if (role === 'logistics') currentTab = logisticTab;
      else if (role === 'darkstore') currentTab = darkStoreTab;
      else if (role === 'consumer') currentTab = consumerTab;
      else if (role === 'admin') currentTab = adminTab;

      return {
        role,
        tab: currentTab,
        batch: urlBatch || null,
        farmerTab,
        logisticTab,
        darkStoreTab,
        consumerTab,
        adminTab
      };
    } catch (_) {
      return { 
        role: 'farmer', 
        tab: 'dashboard', 
        batch: null,
        farmerTab: 'dashboard',
        logisticTab: 'overview',
        darkStoreTab: 'dashboard',
        consumerTab: 'home',
        adminTab: 'explorer'
      };
    }
  };

  const initialUrlState = getInitialState();

  // Splash Screen State
  const [showSplash, setShowSplash] = useState(true);
  const [splashRole, setSplashRole] = useState(initialUrlState.role || 'farmer');

  // Role Portal State: 'farmer', 'logistics', 'darkstore', 'consumer', or 'admin'
  const [activeRole, setActiveRole] = useState(initialUrlState.role);
  const [adminTab, setAdminTab] = useState(initialUrlState.adminTab);

  // Tab state for Farmer portal
  const [farmerTab, setFarmerTab] = useState(initialUrlState.farmerTab);
  const [selectedCropCategory, setSelectedCropCategory] = useState(null);
  const [inventoryList, setInventoryList] = useState([]);
  const [farmerKpis, setFarmerKpis] = useState([]);
  const [farmerCrops, setFarmerCrops] = useState([]);
  const [farmerActivities, setFarmerActivities] = useState([]);
  const [farmerWallet, setFarmerWallet] = useState(null);
  const [farmerTransactions, setFarmerTransactions] = useState([]);
  const [dashboardTrace, setDashboardTrace] = useState(null);
  const [farmerLoading, setFarmerLoading] = useState(true);
  const [selectedBatchId, setSelectedBatchId] = useState(initialUrlState.batch);

  const fetchFarmerData = useCallback(async () => {
    try {
      const [kpiRes, cropsRes, actRes, invRes, txRes] = await Promise.allSettled([
        fetch(`${API_BASE_URL}/farmer/kpis`).then((r) => (r.ok ? r.json() : [])),
        fetch(`${API_BASE_URL}/farmer/crops`).then((r) => (r.ok ? r.json() : [])),
        fetch(`${API_BASE_URL}/farmer/activity`).then((r) => (r.ok ? r.json() : [])),
        fetch(`${API_BASE_URL}/farmer/inventory`).then((r) => (r.ok ? r.json() : null)),
        fetch(`${API_BASE_URL}/farmer/transactions`).then((r) => (r.ok ? r.json() : null)),
      ]);

      if (kpiRes.status === 'fulfilled' && Array.isArray(kpiRes.value)) {
        setFarmerKpis(kpiRes.value);
      }
      if (cropsRes.status === 'fulfilled' && Array.isArray(cropsRes.value)) {
        setFarmerCrops(cropsRes.value);
        setSelectedCropCategory((prev) => {
          if (prev && prev.crops && prev.crops.length > 0) return prev;
          const targetId = storageGet('agrichain_farmer_crop_category') || 'fruits';
          return (
            cropsRes.value.find(
              (c) => c.id === targetId || c.name.toLowerCase() === targetId.toLowerCase()
            ) ||
            cropsRes.value[0] ||
            null
          );
        });
      }
      if (actRes.status === 'fulfilled' && Array.isArray(actRes.value)) {
        setFarmerActivities(actRes.value);
      }
      if (invRes.status === 'fulfilled' && invRes.value && Array.isArray(invRes.value.items)) {
        setInventoryList(invRes.value.items);
        setSelectedBatchId((prev) => {
          if (prev && invRes.value.items.some((item) => item.batchId === prev)) return prev;
          return invRes.value.items[0]?.batchId || null;
        });
      } else {
        setInventoryList([]);
      }
      if (txRes.status === 'fulfilled' && txRes.value) {
        setFarmerWallet(txRes.value.wallet || null);
        setFarmerTransactions(
          Array.isArray(txRes.value.transactions) ? txRes.value.transactions : []
        );
      }
    } catch (err) {
      console.error('Error fetching farmer data from backend:', err);
    } finally {
      setFarmerLoading(false);
    }
  }, []);

  const [resetKey, setResetKey] = useState(0);

  useEffect(() => {
    if (activeRole !== 'farmer' || !selectedBatchId) {
      setDashboardTrace(null);
      return;
    }
    let cancelled = false;
    fetch(`${API_BASE_URL}/batches/${encodeURIComponent(selectedBatchId)}/traceability?role=farmer`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) setDashboardTrace(data);
      })
      .catch(() => {
        if (!cancelled) setDashboardTrace(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeRole, selectedBatchId, resetKey]);

  useEffect(() => {
    fetchFarmerData();
  }, [fetchFarmerData]);

  useEffect(() => {
    const handleResetEvent = () => {
      fetchFarmerData();
      setResetKey((k) => k + 1);
    };
    const handleDataUpdated = () => {
      fetchFarmerData();
    };
    window.addEventListener('agrichain-data-reset', handleResetEvent);
    window.addEventListener('agrichain-data-updated', handleDataUpdated);
    return () => {
      window.removeEventListener('agrichain-data-reset', handleResetEvent);
      window.removeEventListener('agrichain-data-updated', handleDataUpdated);
    };
  }, [fetchFarmerData]);

  // Tab state for Logistics Manager portal
  const [logisticTab, setLogisticTab] = useState(initialUrlState.logisticTab);
  const [logisticBatchId, setLogisticBatchId] = useState(null);

  // Tab state for Dark Store portal
  const [darkStoreTab, setDarkStoreTab] = useState(initialUrlState.darkStoreTab);

  // Tab state for Consumer portal
  const [consumerTab, setConsumerTab] = useState(initialUrlState.consumerTab);
  const [consumerBatchId, setConsumerBatchId] = useState(initialUrlState.batch);

  // Synchronize active role and tab to URL query parameters & localStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('role', activeRole);

      let currentTab = '';
      if (activeRole === 'farmer') currentTab = farmerTab;
      else if (activeRole === 'logistics') currentTab = logisticTab;
      else if (activeRole === 'darkstore') currentTab = darkStoreTab;
      else if (activeRole === 'consumer') currentTab = consumerTab;
      else if (activeRole === 'admin') currentTab = adminTab;

      if (currentTab) {
        url.searchParams.set('tab', currentTab);
      } else {
        url.searchParams.delete('tab');
      }

      if (activeRole === 'consumer' && consumerBatchId) {
        url.searchParams.set('batch', consumerBatchId);
      } else if (activeRole === 'farmer' && selectedBatchId && (farmerTab === 'traceability' || farmerTab === 'crop-details')) {
        url.searchParams.set('batch', selectedBatchId);
      } else {
        url.searchParams.delete('batch');
      }

      const newRelativePathQuery = url.pathname + url.search;
      if (window.location.pathname + window.location.search !== newRelativePathQuery) {
        window.history.replaceState({ role: activeRole, tab: currentTab }, '', newRelativePathQuery);
      }

      storageSet('agrichain_active_role', activeRole);
      if (currentTab) {
        storageSet(`agrichain_${activeRole}_tab`, currentTab);
      }
    } catch (err) {
      console.warn('Could not sync the URL with the current role and tab:', err);
    }
  }, [activeRole, farmerTab, logisticTab, darkStoreTab, consumerTab, adminTab, consumerBatchId, selectedBatchId]);

  // Sync state if user navigates with browser history / URL
  useEffect(() => {
    const handleUrlChange = () => {
      const state = getInitialState();
      if (state.role) setActiveRole(state.role);
      if (state.role === 'farmer') {
        if (state.farmerTab) setFarmerTab(state.farmerTab);
        if (state.batch) setSelectedBatchId(state.batch);
      } else if (state.role === 'logistics') {
        if (state.logisticTab) setLogisticTab(state.logisticTab);
      } else if (state.role === 'darkstore') {
        if (state.darkStoreTab) setDarkStoreTab(state.darkStoreTab);
      } else if (state.role === 'consumer') {
        if (state.consumerTab) setConsumerTab(state.consumerTab);
        if (state.batch) setConsumerBatchId(state.batch);
      } else if (state.role === 'admin') {
        if (state.adminTab) setAdminTab(state.adminTab);
      }
    };
    window.addEventListener('popstate', handleUrlChange);
    return () => window.removeEventListener('popstate', handleUrlChange);
  }, []);

  // Shared Modals state
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isAddStockOpen, setIsAddStockOpen] = useState(false);
  const [isJourneyOpen, setIsJourneyOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);

  const handleViewJourney = (batchId) => {
    if (batchId) setSelectedBatchId(batchId);
    setIsJourneyOpen(true);
  };

  const handleSwitchRole = (newRole) => {
    if (newRole !== activeRole) {
      setActiveRole(newRole);
      storageSet('agrichain_active_role', newRole);
    }
  };

  const handleSelectFarmerTab = (tabId) => {
    setFarmerTab(tabId);
    if (tabId !== 'crop-details') {
      setSelectedCropCategory(null);
    }
    storageSet('agrichain_farmer_tab', tabId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectLogisticTab = (tabId) => {
    setLogisticTab(tabId);
    storageSet('agrichain_logistics_tab', tabId);
    storageSet('agrichain_logistic_tab', tabId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectDarkStoreTab = (tabId) => {
    setDarkStoreTab(tabId);
    storageSet('agrichain_darkstore_tab', tabId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectConsumerTab = (tabId) => {
    setConsumerTab(tabId);
    storageSet('agrichain_consumer_tab', tabId);
  };

  const handleSelectAdminTab = (tabId) => {
    setAdminTab(tabId);
    storageSet('agrichain_admin_tab', tabId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateRoleAndTab = (role, tab, batchId = null) => {
    handleSwitchRole(role);
    if (batchId) {
      if (role === 'consumer') setConsumerBatchId(batchId);
      if (role === 'farmer') setSelectedBatchId(batchId);
    }
    if (role === 'farmer') {
      handleSelectFarmerTab(tab || 'dashboard');
    } else if (role === 'logistics') {
      handleSelectLogisticTab(tab || 'dashboard');
    } else if (role === 'darkstore') {
      handleSelectDarkStoreTab(tab || 'dashboard');
    } else if (role === 'consumer') {
      handleSelectConsumerTab(tab || 'home');
    } else if (role === 'admin') {
      handleSelectAdminTab(tab === 'dashboard' ? 'all' : (tab || 'all'));
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCategory = (category) => {
    setSelectedCropCategory(category);
    if (category?.id) {
      storageSet('agrichain_farmer_crop_category', category.id);
    }
    handleSelectFarmerTab('crop-details');
  };

  const handleAddStock = (newStock) => {
    setInventoryList((prev) => [newStock, ...prev]);
    const bId = newStock.batchId || newStock.batch_id || 'NEW-BATCH';
    const newAct = {
      id: `act-${Date.now()}`,
      type: "order",
      title: `Batch Registered #${bId}`,
      status: "Confirmed",
      statusType: "confirmed",
      date: "Just now",
      amount: `${newStock.name || 'Crop'} Added`,
    };
    setFarmerActivities((prev) => [newAct, ...prev]);
    fetchFarmerData();
    window.dispatchEvent(new CustomEvent('agrichain-data-updated'));
    if (selectedCropCategory) {
      setSelectedCropCategory((prev) => {
        if (!prev) return prev;
        const matches = 
          prev.name.toLowerCase() === (newStock.category || '').toLowerCase() ||
          prev.id.toLowerCase() === (newStock.category || '').toLowerCase();
        if (matches) {
          return {
            ...prev,
            crops: [{
              name: newStock.name,
              quantity: newStock.quantity,
              value: newStock.value,
              status: newStock.status || "In Stock",
              quality: `Fresh Organic ${newStock.name}`
            }, ...(prev.crops || [])]
          };
        }
        return prev;
      });
    }
  };

  const ROLE_NAMES = {
    farmer: 'Farmer',
    logistics: 'Logistics Manager',
    darkstore: 'Dark Store Manager',
    consumer: 'Consumer',
    admin: 'Admin',
  };

  const { count: unreadNotifsCount } = useNotificationCount(activeRole);

  const [currentUser, setCurrentUser] = useState(() => {
    const saved = storageGet('agrichain_current_user');
    if (!saved) return null;
    try {
      return JSON.parse(saved);
    } catch (err) {
      console.warn('Ignoring an unreadable saved login:', err);
      storageRemove('agrichain_current_user');
      return null;
    }
  });
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);

  const handleLogout = () => {
    storageRemove('agrichain_current_user');
    fetch(`${API_BASE_URL}/auth/logout`, { method: 'POST' }).catch((err) => {
      console.warn('Logout request failed; the local session is cleared anyway:', err);
    });
    setCurrentUser(null);
    setIsLoginModalOpen(true);
  };

  const handleLoginSuccess = (user) => {
    setCurrentUser(user);
    storageSet('agrichain_current_user', JSON.stringify(user));
    if (user && user.role) {
      const defaultTab = user.role === 'admin' ? 'all' : (user.role === 'consumer' ? 'home' : 'dashboard');
      handleNavigateRoleAndTab(user.role, defaultTab);
    }
    setIsLoginModalOpen(false);
  };

  return (
    <WalletProvider>
      <div className="min-h-screen bg-[#FAF7F0] text-[#3B3028] font-sans antialiased flex flex-col select-none">

        
        {/* Persistent Top Navigation Bar (Role Switcher & Web3 Wallet) */}
        <header className={`sticky top-0 z-40 bg-[#FAF7F0]/95 backdrop-blur-md border-b border-[#E6E1D5] px-3 sm:px-6 lg:px-8 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-3 shadow-2xs transition-all ${
          activeRole === 'consumer' ? 'w-full ml-0' : 'w-full md:w-[calc(100%-16rem)] md:ml-64'
        }`}>
          {/* Left: Seamless Merged Logo & Active Portal Indicator */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <img 
              src="/images/agrichain_logo_clean.png" 
              alt="AgriChain Logo" 
              className="h-7 w-auto object-contain mix-blend-multiply flex-shrink-0" 
            />
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#354424] animate-pulse" />
              <span className="text-xs font-black text-[#2D2620] uppercase tracking-wider hidden sm:inline">
                {activeRole === 'logistics' && 'Logistics Manager'}
                {activeRole === 'farmer' && 'Farmer'}
                {activeRole === 'darkstore' && 'Dark Store Manager'}
                {activeRole === 'consumer' && 'Consumer'}
                {activeRole === 'admin' && 'Admin'}
              </span>
            </div>
          </div>

          {/* Right: Role Switcher & Web3 Wallet Control Bar */}
          <div className="flex items-center gap-1 sm:gap-1.5 p-1 bg-white/95 rounded-2xl border border-[#E6E1D5] shadow-xs max-w-[calc(100vw-85px)] sm:max-w-none overflow-x-auto no-scrollbar whitespace-nowrap flex-shrink min-w-0">
            <button
              onClick={() => handleSwitchRole('farmer')}
              className={`px-2 sm:px-3 h-[28px] sm:h-[32px] rounded-xl text-[11px] sm:text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1 sm:gap-1.5 whitespace-nowrap flex-shrink-0 ${
                activeRole === 'farmer' 
                  ? 'bg-[#3D4E2A] text-white shadow-xs' 
                  : 'text-[#666057] hover:text-[#2D2620]'
              }`}
            >
              <span>🌿</span>
              <span>Farmer</span>
            </button>
            <button
              onClick={() => handleSwitchRole('logistics')}
              className={`px-2 sm:px-3 h-[28px] sm:h-[32px] rounded-xl text-[11px] sm:text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1 sm:gap-1.5 whitespace-nowrap flex-shrink-0 ${
                activeRole === 'logistics' 
                  ? 'bg-[#354424] text-white shadow-xs' 
                  : 'text-[#666057] hover:text-[#2D2620]'
              }`}
            >
              <span>🚛</span>
              <span>Logistics</span>
            </button>
            <button
              onClick={() => handleSwitchRole('darkstore')}
              className={`px-2 sm:px-3 h-[28px] sm:h-[32px] rounded-xl text-[11px] sm:text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1 sm:gap-1.5 whitespace-nowrap flex-shrink-0 ${
                activeRole === 'darkstore' 
                  ? 'bg-[#3D4E2A] text-white shadow-xs' 
                  : 'text-[#666057] hover:text-[#2D2620]'
              }`}
            >
              <span>🏬</span>
              <span>Dark Store</span>
            </button>
            <button
              onClick={() => {
                handleSwitchRole('consumer');
                if (consumerTab === 'onboarding') handleSelectConsumerTab('home');
              }}
              className={`px-2 sm:px-3 h-[28px] sm:h-[32px] rounded-xl text-[11px] sm:text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1 sm:gap-1.5 whitespace-nowrap flex-shrink-0 ${
                activeRole === 'consumer' 
                  ? 'bg-[#354424] text-white shadow-xs' 
                  : 'text-[#666057] hover:text-[#2D2620]'
              }`}
            >
              <span>🛒</span>
              <span>Consumer</span>
            </button>
            <button
              onClick={() => handleSwitchRole('admin')}
              className={`px-2 sm:px-3 h-[28px] sm:h-[32px] rounded-xl text-[11px] sm:text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1 sm:gap-1.5 whitespace-nowrap flex-shrink-0 ${
                activeRole === 'admin' 
                  ? 'bg-[#3D4E2A] text-white shadow-xs' 
                  : 'text-[#666057] hover:text-[#2D2620]'
              }`}
            >
              <span>⚡</span>
              <span>Admin</span>
            </button>

            <div className="h-5 w-px bg-[#E6E1D5] mx-0.5 sm:mx-1 flex-shrink-0" />

            {/* Universal Notification Bell with Unread Badge */}
            <button
              onClick={() => setIsNotificationsOpen(true)}
              className="relative p-1 sm:p-1.5 h-[28px] sm:h-[32px] w-[28px] sm:w-[32px] rounded-xl bg-white hover:bg-[#FAF7F0] border border-[#E6E1D5] flex items-center justify-center text-[#2D2620] cursor-pointer transition-colors shadow-2xs flex-shrink-0"
              title="View Live Notifications & Alerts"
            >
              <Bell className="w-3.5 sm:w-4 h-3.5 sm:h-4 text-[#354424]" />
              {unreadNotifsCount > 0 && (
                <span className="absolute -top-1 -right-1 w-3.5 sm:w-4 h-3.5 sm:h-4 rounded-full bg-[#354424] text-white text-[8px] sm:text-[9px] font-black flex items-center justify-center border border-white">
                  {unreadNotifsCount}
                </span>
              )}
            </button>

            {/* Active User Account & Switch Persona Button */}
            <WalletConnect 
              activeRole={activeRole} 
              currentUser={currentUser}
              onSwitchAccount={() => setIsLoginModalOpen(true)}
            />
          </div>
        </header>

      {/* ========================================== */}
      {/* 1. LOGISTICS PARTNER PORTAL VIEW          */}
      {/* ========================================== */}
      {activeRole === 'logistics' && (
        <>
          <LogisticSidebar 
            currentTab={logisticTab} 
            onSelectTab={handleSelectLogisticTab} 
            onLogout={handleLogout}
          />

          <main className="min-w-0 flex-1 md:ml-64 w-full md:w-[calc(100%-16rem)] px-4 sm:px-6 lg:px-8 pb-24 md:pb-8 pt-4 sm:pt-6">
            {logisticTab === 'overview' && (
              <LogisticOverviewView
                onSelectBatchForCustody={(bId) => {
                  setLogisticBatchId(bId);
                  handleSelectLogisticTab('custody');
                }}
                onNavigate={handleSelectLogisticTab}
                onOpenNotifications={() => setIsNotificationsOpen(true)}
              />
            )}
            {logisticTab === 'custody' && (
              <TransitCustodyView
                initialBatchId={logisticBatchId}
                onOpenNotifications={() => setIsNotificationsOpen(true)}
              />
            )}
            {logisticTab === 'transactions' && (
              <LogisticTransactionsView
                onOpenNotifications={() => setIsNotificationsOpen(true)}
              />
            )}
            {logisticTab === 'profile' && (
              <LogisticProfileView
                onLogout={handleLogout}
                onBack={() => handleSelectLogisticTab('overview')}
              />
            )}
          </main>

          <LogisticBottomNav 
            currentTab={logisticTab} 
            onSelectTab={handleSelectLogisticTab} 
          />
        </>
      )}

      {/* ========================================== */}
      {/* 2. FARMER PORTAL VIEW                      */}
      {/* ========================================== */}
      {activeRole === 'farmer' && (
        <>
          <FarmerSidebar 
            currentTab={farmerTab} 
            onSelectTab={handleSelectFarmerTab} 
            onLogout={handleLogout}
          />

          <main className="min-w-0 flex-1 md:ml-64 w-full md:w-[calc(100%-16rem)] px-4 sm:px-6 lg:px-8 pb-24 md:pb-8 pt-4 sm:pt-6">
            {farmerTab === 'dashboard' && (
              <div className="flex flex-col gap-6 animate-fade-in">
                <FarmerHeader 
                  onOpenNotifications={() => setIsNotificationsOpen(true)} 
                  onOpenAddStock={() => setIsAddStockOpen(true)} 
                />
                <FarmerKPICards metrics={farmerKpis} onCardClick={(type) => handleSelectFarmerTab(type)} />
                
                {/* Upper Row: Crop Overview & Recent Activity */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7">
                    <FarmerCropOverview categories={farmerCrops} onSelectCategory={handleSelectCategory} onViewAll={() => handleSelectFarmerTab('my-crops')} />
                  </div>
                  <div className="lg:col-span-5 flex flex-col">
                    <FarmerRecentActivity activities={farmerActivities} onViewAll={() => handleSelectFarmerTab('orders')} />
                  </div>
                </div>

                {/* LOWER DASHBOARD SUMMARY: LIVE BATCH TRACEABILITY & INR WALLET */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
                  
                  {/* LEFT CARD: LIVE TRACEABILITY WITH VERTICAL BATCH DROPDOWN (lg:col-span-6) */}
                  <div className="lg:col-span-6 bg-white rounded-3xl p-6 border border-[#E6E1D5] shadow-xs flex flex-col justify-between space-y-5">
                    <div className="space-y-4">
                      <div>
                        <button 
                          onClick={() => handleSelectFarmerTab('traceability')}
                          className="flex items-center gap-2.5 text-xl font-extrabold text-[#2D2620] hover:text-[#556B2F] transition-colors cursor-pointer group"
                        >
                          <span>Live Batch Traceability</span>
                          <div className="w-7 h-7 rounded-full bg-[#FAF7F0] border border-[#E6E1D5] flex items-center justify-center text-[#2D2620] group-hover:bg-[#E6E1D5] group-hover:translate-x-0.5 transition-all flex-shrink-0">
                            <ArrowRight className="w-3.5 h-3.5 text-[#2D2620]" />
                          </div>
                        </button>
                        <p className="text-xs text-[#666057] mt-1 font-medium">
                          Select any harvest batch to inspect live custody stamps & QR provenance
                        </p>
                      </div>

                      <FarmerBatchDropdownSelector
                        batches={inventoryList}
                        selectedBatchId={selectedBatchId}
                        onSelect={(bId) => setSelectedBatchId(bId)}
                        label=""
                        compact
                      />

                      {/* Live 4-Stage Custody Stepper */}
                      {(() => {
                        const steps = dashboardTrace?.steps || [];
                        const stages = [
                          { label: 'Farmer', icon: '🌱', step: steps[0] },
                          { label: 'Logistics', icon: '🚚', step: steps[1] },
                          { label: 'Dark Store', icon: '🏬', step: steps[2] },
                          { label: 'Consumer', icon: '🛒', step: steps[3] },
                        ];
                        return (
                          <div className="py-2">
                            <div className="flex items-center justify-between relative">
                              <div className="absolute top-4 left-6 right-6 h-0.5 bg-[#E6E1D5] -z-0" />
                              {stages.map((st) => {
                                const done = Boolean(st.step?.txHash || (st.step?.timestamp && st.step.timestamp !== 'Pending'));
                                return (
                                  <div key={st.label} className="flex flex-col items-center z-10 text-center max-w-[78px]">
                                    <div
                                      className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-extrabold shadow-xs border ${
                                        done
                                          ? 'bg-[#EBF3E8] border-[#556B2F]/40 text-[#3D4E2A]'
                                          : 'bg-[#FAF7F0] border-[#E6E1D5] text-[#8C8275]'
                                      }`}
                                    >
                                      {st.icon}
                                    </div>
                                    <span className="text-xs font-bold text-[#2D2620] mt-1.5">{st.label}</span>
                                    <span
                                      className={`text-[10px] font-bold truncate max-w-[78px] ${
                                        done ? 'text-[#556B2F]' : 'text-[#8C8275]'
                                      }`}
                                    >
                                      {done ? (st.step?.timestamp?.split(' ')[1] || 'Settled') : 'Pending'}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}

                      {/* Live Selected Batch Detail Card */}
                      {selectedBatchId && (dashboardTrace || inventoryList.length > 0) ? (
                        (() => {
                          const activeItem = inventoryList.find((b) => b.batchId === selectedBatchId) || inventoryList[0];
                          return (
                            <div className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] space-y-2 text-xs">
                              <div className="flex items-center justify-between">
                                <span className="text-[#666057] font-semibold">Crop & Batch</span>
                                <span className="font-extrabold text-[#2D2620]">
                                  {dashboardTrace?.product || activeItem?.name} ({selectedBatchId})
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="text-[#666057] font-semibold">Custody Holder</span>
                                <span className="font-extrabold text-[#2D2620]">
                                  {dashboardTrace?.currentHolder || activeItem?.status}
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="text-[#666057] font-semibold">Asking / Active Value</span>
                                <span className="font-extrabold font-mono text-[#3D4E2A]">
                                  {formatFarmerInr(
                                    dashboardTrace?.activePricePaise ?? activeItem?.activePricePaise ?? 0
                                  )}
                                </span>
                              </div>
                            </div>
                          );
                        })()
                      ) : (
                        <div className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] text-xs text-[#666057] text-center">
                          No batches recorded yet. Add a harvest batch to begin live traceability.
                        </div>
                      )}
                    </div>

                    <button 
                      disabled={!selectedBatchId}
                      onClick={() => selectedBatchId && handleViewJourney(selectedBatchId)}
                      className="w-full py-3.5 rounded-xl bg-[#3D4E2A] text-white text-xs sm:text-sm font-extrabold hover:bg-[#2A371B] transition-all cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      View Full Journey & QR Passport
                    </button>
                  </div>

                  {/* RIGHT CARD: TRANSACTION HISTORY & INR WALLET (lg:col-span-6) */}
                  <div
                    data-testid="dashboard-inr-wallet-card"
                    className="lg:col-span-6 bg-white rounded-3xl p-6 border border-[#E6E1D5] shadow-xs flex flex-col justify-between space-y-5"
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <button 
                          onClick={() => handleSelectFarmerTab('transactions')}
                          className="flex items-center gap-2.5 text-xl font-extrabold text-[#2D2620] hover:text-[#556B2F] transition-colors cursor-pointer group"
                        >
                          <span>Transaction History & INR Wallet</span>
                          <div className="w-7 h-7 rounded-full bg-[#FAF7F0] border border-[#E6E1D5] flex items-center justify-center text-[#2D2620] group-hover:bg-[#E6E1D5] group-hover:translate-x-0.5 transition-all flex-shrink-0">
                            <ArrowRight className="w-3.5 h-3.5 text-[#2D2620]" />
                          </div>
                        </button>
                        <button
                          onClick={() => handleSelectFarmerTab('transactions')}
                          className="px-3 py-1.5 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] text-xs font-bold text-[#2D2620] hover:bg-[#F4F5E6] cursor-pointer whitespace-nowrap"
                        >
                          Full Ledger
                        </button>
                      </div>

                      {/* Live INR Wallet Balance Banner */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5]">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-2xl bg-[#3D4E2A] text-white flex items-center justify-center shadow-xs flex-shrink-0">
                            <Wallet className="w-5 h-5" />
                          </div>
                          <div>
                            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#666057] block">
                              Live On-Chain INR Balance
                            </span>
                            <div className="text-2xl font-extrabold font-mono text-[#2D2620]">
                              {farmerWallet ? formatFarmerInr(farmerWallet.balancePaise) : '₹ 0.00'}
                            </div>
                          </div>
                        </div>

                        <div className="text-left sm:text-right text-xs space-y-0.5">
                          <div className="text-[#666057]">
                            Cumulative Credited:{' '}
                            <strong className="font-mono text-[#3D4E2A]">
                              {farmerWallet ? formatFarmerInr(farmerWallet.totalCreditedPaise) : '₹ 0.00'}
                            </strong>
                          </div>
                          {farmerWallet && farmerWallet.totalSpoilageImpactPaise > 0 && (
                            <div className="text-amber-800 font-bold font-mono">
                              Spoilage Impact: -{formatFarmerInr(farmerWallet.totalSpoilageImpactPaise)}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Recent Transactions with Downstream Waterfall & Spoilage Alerts */}
                      <div className="space-y-2.5">
                        <span className="text-[11px] font-extrabold text-[#8C8275] uppercase tracking-wider block">
                          Recent Settlements & Price Breakdowns
                        </span>

                        {farmerTransactions.length === 0 ? (
                          <div className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] text-xs text-[#666057] text-center">
                            No on-chain settlements recorded yet.
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {farmerTransactions.slice(0, 3).map((tx) => {
                              const trail = tx.batchDetail?.priceTrail;
                              const spoilage = tx.batchDetail?.spoilageReports || [];
                              return (
                                <button
                                  key={tx.id}
                                  type="button"
                                  onClick={() => handleSelectFarmerTab('transactions')}
                                  className="w-full text-left p-3.5 rounded-2xl bg-[#FAF7F0]/80 hover:bg-[#F4F5E6]/70 border border-[#E6E1D5] transition-colors space-y-1.5 cursor-pointer"
                                >
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="font-mono font-extrabold text-[#2D2620] bg-white border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                                        {tx.batchId}
                                      </span>
                                      <span className="font-bold text-[#2D2620] truncate">
                                        {tx.cropName}
                                      </span>
                                    </div>
                                    <span
                                      className={`font-mono font-extrabold whitespace-nowrap ${
                                        tx.direction === 'CREDIT' ? 'text-[#1E7E34]' : 'text-[#2D2620]'
                                      }`}
                                    >
                                      {tx.direction === 'CREDIT'
                                        ? `+${formatFarmerInr(tx.amountPaise)}`
                                        : formatFarmerInr(tx.amountPaise)}
                                    </span>
                                  </div>

                                  {trail && (
                                    <div className="text-[11px] font-mono text-[#666057] flex flex-wrap gap-x-2">
                                      <span>F: {formatFarmerInr(trail.farmerPricePaise)}</span>
                                      <span>→ L: {trail.logisticsPricePaise ? formatFarmerInr(trail.logisticsPricePaise) : '—'}</span>
                                      <span>→ D: {trail.darkstorePricePaise ? formatFarmerInr(trail.darkstorePricePaise) : '—'}</span>
                                      <span>→ C: {trail.consumerPricePaise ? formatFarmerInr(trail.consumerPricePaise) : '—'}</span>
                                    </div>
                                  )}

                                  {spoilage.length > 0 && (
                                    <div className="text-[11px] font-bold text-amber-800 flex items-center gap-1">
                                      <AlertTriangle className="w-3 h-3 flex-shrink-0" />
                                      <span className="truncate">
                                        {spoilage[0].remark} (-{formatFarmerInr(spoilage[0].deductionPaise)})
                                      </span>
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    <button
                      onClick={() => handleSelectFarmerTab('transactions')}
                      className="w-full py-3.5 rounded-xl bg-[#FAF7F0] hover:bg-[#F4F5E6] border border-[#E6E1D5] text-[#2D2620] text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <IndianRupee className="w-4 h-4 text-[#3D4E2A]" />
                      <span>Open Transactions & INR Wallet Ledger</span>
                    </button>
                  </div>

                </div>
              </div>
            )}

            {farmerTab === 'my-crops' && (
              <MyCropsView 
                categories={farmerCrops} 
                onSelectCategory={handleSelectCategory} 
                onBack={() => handleSelectFarmerTab('dashboard')} 
              />
            )}
            {farmerTab === 'crop-details' && (
              <CropDetailsView 
                category={selectedCropCategory} 
                onBack={() => handleSelectFarmerTab('my-crops')} 
                onSelectCrop={(crop) => {
                  if (crop?.batch_id) handleViewJourney(crop.batch_id);
                }}
              />
            )}
            {farmerTab === 'inventory' && (
              <FarmerInventoryView 
                items={inventoryList} 
                onBack={() => handleSelectFarmerTab('dashboard')} 
                onAddItem={() => setIsAddStockOpen(true)} 
                onOpenAddStock={() => setIsAddStockOpen(true)} 
                onSelectItem={(item) => handleViewJourney(item.batchId || item.id)} 
              />
            )}
            {farmerTab === 'orders' && (
              <FarmerOrdersView 
                onBack={() => handleSelectFarmerTab('dashboard')} 
                onSelectOrder={(ord) => ord?.batchId && handleViewJourney(ord.batchId)} 
              />
            )}
            {(farmerTab === 'traceability' || farmerTab === 'shipments') && (
              <FarmerTraceabilityView 
                onBack={() => handleSelectFarmerTab('dashboard')} 
                initialBatchId={selectedBatchId}
              />
            )}
            {(farmerTab === 'transactions' || farmerTab === 'earnings') && (
              <FarmerTransactionsView 
                onBack={() => handleSelectFarmerTab('dashboard')} 
              />
            )}
            {farmerTab === 'profile' && (
              <FarmerProfileView 
                onBack={() => handleSelectFarmerTab('dashboard')} 
                onLogout={handleLogout} 
              />
            )}
          </main>

          <FarmerBottomNav currentTab={farmerTab} onSelectTab={handleSelectFarmerTab} onOpenMore={() => setIsMoreOpen(true)} />
        </>
      )}

      {/* ========================================== */}
      {/* 3. DARK STORE PORTAL VIEW                  */}
      {/* ========================================== */}
      {activeRole === 'darkstore' && (
        <DarkStoreApp 
          key={`darkstore-${resetKey}`} 
          currentTab={darkStoreTab}
          onSelectTab={handleSelectDarkStoreTab}
          onLogout={handleLogout}
        />
      )}

      {/* ========================================== */}
      {/* 4. CONSUMER PORTAL VIEW                    */}
      {/* ========================================== */}
      {activeRole === 'consumer' && (
        <div key={`consumer-${resetKey}`} className="w-full min-h-screen flex-1 bg-[#FAF7F0]">
          <ConsumerApp 
            currentTab={consumerTab}
            initialBatchId={consumerBatchId}
            onSelectTab={handleSelectConsumerTab}
            onLogout={(role) => {
              if (role) handleSwitchRole(role);
              else handleLogout();
            }} 
          />
        </div>
      )}

      {/* ========================================== */}
      {/* 5. MASTER ADMIN GOVERNANCE PORTAL VIEW     */}
      {/* ========================================== */}
      {activeRole === 'admin' && (
        <>
          <AdminSidebar 
            currentTab={adminTab}
            onSelectTab={handleSelectAdminTab}
            onLogout={handleLogout}
          />
          <AdminPortalView currentTab={adminTab} onSelectTab={handleSelectAdminTab} />
          <AdminBottomNav 
            currentTab={adminTab}
            onSelectTab={handleSelectAdminTab}
          />
        </>
      )}

      {/* Shared Modals */}
      <MoreMenuSheet isOpen={isMoreOpen} onClose={() => setIsMoreOpen(false)} onSelectTab={handleSelectFarmerTab} currentTab={farmerTab} onLogout={handleLogout} />
      <AddStockModal isOpen={isAddStockOpen} onClose={() => setIsAddStockOpen(false)} onAddStock={handleAddStock} />
      <ViewJourneyModal isOpen={isJourneyOpen} onClose={() => setIsJourneyOpen(false)} batchId={selectedBatchId} />
      <NotificationsModal isOpen={isNotificationsOpen} onClose={() => setIsNotificationsOpen(false)} role={activeRole} />
      <LoginModal 
        isOpen={isLoginModalOpen} 
        onClose={() => setIsLoginModalOpen(false)} 
        onLoginSuccess={handleLoginSuccess}
        currentRole={activeRole}
      />

      {/* Splash Screen */}
      {showSplash && (
        <SplashScreen 
          role={splashRole} 
          onFinish={() => setShowSplash(false)} 
        />
      )}

    </div>
  </WalletProvider>
  );
}
