import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ShoppingBag,
  Search,
  CheckCircle2,
  QrCode,
  AlertTriangle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import {
  CATEGORY_META,
  formatInr,
  formatRateInr,
  getProduceImage,
  resolveCategoryImage,
} from '../../Farmer/utils/format';

export const HomeView = ({
  cartItems = [],
  setCartItems,
  walletBalancePaise = null,
  onInspectOrigin,
  onOrderCompleted,
}) => {
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutBanner, setCheckoutBanner] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  // Delivery spoilage form state on purchased orders
  const [spoilageOrderId, setSpoilageOrderId] = useState(null);
  const [spoilagePct, setSpoilagePct] = useState('10');
  const [spoilageRemark, setSpoilageRemark] = useState('');
  const [spoilageBusy, setSpoilageBusy] = useState(false);

  const loadMarketplace = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, ordRes] = await Promise.all([
        fetch(`${API_BASE_URL}/consumer/products`),
        fetch(`${API_BASE_URL}/consumer/orders`),
      ]);
      if (prodRes.ok) {
        const list = await prodRes.json();
        setProducts(Array.isArray(list) ? list : []);
      }
      if (ordRes.ok) {
        const ordList = await ordRes.json();
        setOrders(Array.isArray(ordList) ? ordList : []);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load marketplace products');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMarketplace();
    const onUpdated = () => loadMarketplace();
    window.addEventListener('agrichain-data-updated', onUpdated);
    window.addEventListener('agrichain-data-reset', onUpdated);
    return () => {
      window.removeEventListener('agrichain-data-updated', onUpdated);
      window.removeEventListener('agrichain-data-reset', onUpdated);
    };
  }, [loadMarketplace]);

  const categoryCards = useMemo(() => {
    const counts = {};
    for (const p of products) {
      const cid = String(p.category || 'vegetables').toLowerCase();
      counts[cid] = (counts[cid] || 0) + 1;
    }
    return [
      { id: 'all', name: 'All Produce', image: '/images/vegetables_ref.png', count: products.length },
      ...CATEGORY_META.map((m) => ({ ...m, count: counts[m.id] || 0 })),
    ];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'all' && String(p.category || '').toLowerCase() !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.batchId || '').toLowerCase().includes(q) ||
        String(p.origin || '').toLowerCase().includes(q)
      );
    });
  }, [products, selectedCategory, searchQuery]);

  const stats = useMemo(() => {
    const shares = products
      .map((p) => p.farmerSharePct)
      .filter((v) => v !== null && v !== undefined && !Number.isNaN(Number(v)));
    const avgShare =
      shares.length > 0
        ? (shares.reduce((a, b) => a + Number(b), 0) / shares.length).toFixed(1)
        : '—';
    const totalSpentPaise = orders.reduce((acc, o) => acc + Number(o.totalPaise || 0), 0);
    return { avgShare, totalSpentPaise };
  }, [products, orders]);

  const handleAddToCart = (product) => {
    if (cartItems.some((c) => c.batchId === product.batchId)) return;
    setCartItems((prev) => [...prev, product]);
  };

  const handleCheckout = async (itemsToBuy) => {
    if (!itemsToBuy || itemsToBuy.length === 0) return;
    setCheckingOut(true);
    setErrorMsg(null);
    setCheckoutBanner(null);

    try {
      const payload = {
        items: itemsToBuy.map((item) => ({
          batchId: item.batchId,
          name: item.name,
          quantity: 1,
          price: item.price,
        })),
      };
      const res = await fetch(`${API_BASE_URL}/consumer/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || 'On-chain INR Wallet checkout failed');

      const boughtIds = new Set(itemsToBuy.map((i) => i.batchId));
      setCartItems((prev) => prev.filter((c) => !boughtIds.has(c.batchId)));

      const firstOrder = body.orders?.[0];
      setCheckoutBanner(
        `Checkout settled on-chain for ${itemsToBuy.length} harvest lot(s)` +
          (firstOrder?.tx_hash ? ` (Tx: ${firstOrder.tx_hash.slice(0, 14)}...)` : '.')
      );
      await loadMarketplace();
      if (onOrderCompleted) onOrderCompleted();
      window.dispatchEvent(new CustomEvent('agrichain-data-updated'));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setCheckingOut(false);
    }
  };

  const handleLogDeliverySpoilage = async (batchId) => {
    const pct = parseFloat(spoilagePct);
    if (!pct || pct <= 0 || pct > 100 || !spoilageRemark.trim()) {
      setErrorMsg('Enter spoilage % (0.1 - 100) and a delivery remark.');
      return;
    }
    setSpoilageBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE_URL}/batches/${encodeURIComponent(batchId)}/spoilage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reporter_role: 'consumer',
          deduction_bps: Math.round(pct * 100),
          remark: spoilageRemark.trim(),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || 'Failed to record delivery spoilage remark');

      setSpoilageOrderId(null);
      setSpoilageRemark('');
      setCheckoutBanner(
        `Delivery spoilage logged on-chain for ${batchId} (-${formatInr(body.deduction_paise)}).`
      );
      await loadMarketplace();
      window.dispatchEvent(new CustomEvent('agrichain-data-updated'));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSpoilageBusy(false);
    }
  };

  const cartTotalPaise = cartItems.reduce((acc, item) => acc + Number(item.pricePaise || 0), 0);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* 4 Illustrated Consumer Transparency & Wallet KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div
          style={{ backgroundColor: '#F4EEF8' }}
          className="rounded-2xl p-4 sm:p-5 border border-[#E4D7EC] flex items-center justify-between"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-[#3B3028] block mb-1">
              Available INR Wallet Balance
            </span>
            <span className="text-xl sm:text-2xl font-extrabold font-mono text-[#2D2620] block truncate">
              {walletBalancePaise !== null && walletBalancePaise !== undefined
                ? formatInr(walletBalancePaise)
                : '₹ 0.00'}
            </span>
            <span className="text-[11px] font-bold text-[#7C3AED] mt-0.5 block">
              CONSUMER_ROLE Ledger
            </span>
          </div>
          <div className="w-14 h-14 sm:w-16 sm:h-16 flex-shrink-0 pl-2 flex items-center justify-center">
            <img src="/images/wallet_kpi.png" alt="Consumer Wallet" className="w-full h-full object-contain" />
          </div>
        </div>

        <div
          style={{ backgroundColor: '#F4F5E6' }}
          className="rounded-2xl p-4 sm:p-5 border border-[#E2E5D4] flex items-center justify-between"
        >
          <div>
            <span className="text-xs font-semibold text-[#3B3028] block mb-1">Verified Fresh Lots</span>
            <div className="text-2xl sm:text-3xl font-extrabold text-[#2D2620]">{products.length}</div>
            <span className="text-[11px] font-bold text-[#556B2F] mt-0.5 block">Ready for checkout</span>
          </div>
          <div className="w-14 h-14 sm:w-16 sm:h-16 flex-shrink-0 pl-2 flex items-center justify-center">
            <img src="/images/vegetables_ref.png" alt="Fresh Lots" className="w-full h-full object-contain" />
          </div>
        </div>

        <div
          style={{ backgroundColor: '#FDF3E7' }}
          className="rounded-2xl p-4 sm:p-5 border border-[#F4E2CF] flex items-center justify-between"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-[#3B3028] block mb-1">My Farm Purchases</span>
            <div className="text-2xl sm:text-3xl font-extrabold text-[#2D2620]">{orders.length}</div>
            <span className="text-[11px] font-bold text-[#B85C38] mt-0.5 block font-mono truncate">
              Spent: {formatInr(stats.totalSpentPaise)}
            </span>
          </div>
          <div className="w-14 h-14 sm:w-16 sm:h-16 flex-shrink-0 pl-2 flex items-center justify-center">
            <img src="/images/sack_kpi.png" alt="Purchases" className="w-full h-full object-contain" />
          </div>
        </div>

        <div
          style={{ backgroundColor: '#EBF3FA' }}
          className="rounded-2xl p-4 sm:p-5 border border-[#D6E3F2] flex items-center justify-between"
        >
          <div>
            <span className="text-xs font-semibold text-[#3B3028] block mb-1">Avg Farmer Share</span>
            <div className="text-2xl sm:text-3xl font-extrabold text-[#2D2620]">
              {stats.avgShare === '—' ? '100%' : `${stats.avgShare}%`}
            </div>
            <span className="text-[11px] font-bold text-[#2B6CB0] mt-0.5 block">QR provenance verified</span>
          </div>
          <div className="w-14 h-14 sm:w-16 sm:h-16 flex-shrink-0 pl-2 flex items-center justify-center">
            <img src="/images/plant_sprout_cleaned.png" alt="Farmer Share" className="w-full h-full object-contain" />
          </div>
        </div>
      </div>

      {/* Illustrated Produce Categories + Search Bar */}
      <div className="bg-white rounded-3xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-[#2D2620]">Browse Farm Produce Categories</h2>
            <p className="text-xs text-[#666057]">Select a harvest category or search verified batches</p>
          </div>
          <div className="w-full sm:w-80 flex items-center gap-2 bg-[#FAF7F0] border border-[#E6E1D5] rounded-xl px-3.5 py-2.5">
            <Search className="w-4 h-4 text-[#666057]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search farm produce, Batch ID, or origin..."
              className="w-full text-xs text-[#2D2620] bg-transparent focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {categoryCards.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`rounded-2xl p-3 border text-center flex flex-col items-center cursor-pointer transition-all group ${
                  active
                    ? 'bg-[#3D4E2A] text-white border-[#3D4E2A] shadow-xs'
                    : 'bg-[#FAF7F0] text-[#2D2620] border-[#E6E1D5] hover:border-[#7A8B52]'
                }`}
              >
                <div className="w-12 h-12 rounded-xl bg-white p-1.5 border border-[#E6E1D5] mb-1.5 flex items-center justify-center group-hover:scale-105 transition-transform">
                  <img src={cat.image} alt={cat.name} className="w-full h-full object-contain" />
                </div>
                <span className="text-[11px] font-extrabold leading-tight line-clamp-1">{cat.name}</span>
                <span
                  className={`text-[10px] font-bold mt-0.5 ${
                    active ? 'text-[#D4DAC5]' : 'text-[#556B2F]'
                  }`}
                >
                  {cat.count} {cat.count === 1 ? 'lot' : 'lots'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
          {errorMsg}
        </div>
      )}

      {checkoutBanner && (
        <div
          data-testid="consumer-checkout-banner"
          className="p-4 rounded-2xl bg-[#EBF3E8] border border-[#B7D7B2] text-[#1E4620] text-xs font-bold flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-[#3D4E2A] flex-shrink-0" />
          <span>{checkoutBanner}</span>
        </div>
      )}

      {/* Main Content Grid: Marketplace Products + Cart Checkout Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className={cartItems.length > 0 ? 'lg:col-span-8' : 'lg:col-span-12'}>
          <div className="flex items-center justify-between mb-3">
            <h1 className="text-lg font-extrabold text-[#2D2620]">
              Fresh Verified Farm Produce ({filteredProducts.length})
            </h1>
          </div>

          {loading && products.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E6E1D5] p-8 text-center text-xs text-[#666057]">
              Loading live retail harvest batches...
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E6E1D5] p-8 text-center text-xs text-[#666057]">
              No batches currently listed at retail. Ask Dark Store Manager to list batches or seed sample data from Admin.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProducts.map((product) => {
                const inCart = cartItems.some((c) => c.batchId === product.batchId);
                return (
                  <div
                    key={product.batchId}
                    data-product-batch={product.batchId}
                    className="bg-white rounded-2xl border border-[#E6E1D5] overflow-hidden shadow-xs flex flex-col justify-between hover:border-[#556B2F] hover:shadow-md transition-all group"
                  >
                    {/* Farmer-style Visual Produce Stage */}
                    <div className="relative bg-[#FAF7F0] border-b border-[#E6E1D5] p-4 flex items-center justify-center h-44">
                      <div className="absolute top-3 left-3">
                        <span className="font-mono text-[10px] font-extrabold text-[#2D2620] bg-white border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                          {product.batchId}
                        </span>
                      </div>
                      <div className="absolute top-3 right-3">
                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#F4F5E6] text-[#3D4E2A] border border-[#C2CBAD]">
                          {product.status}
                        </span>
                      </div>
                      <div className="w-28 h-28 rounded-2xl bg-white p-2.5 border border-[#E6E1D5] shadow-xs flex items-center justify-center group-hover:scale-105 transition-transform duration-200">
                        <img
                          src={getProduceImage(product)}
                          alt={product.name}
                          onError={(e) => { e.currentTarget.src = resolveCategoryImage(product.category); }}
                          className="w-full h-full object-contain"
                        />
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                      <div className="space-y-2">
                        <div>
                          <h3 className="text-base font-extrabold text-[#2D2620]">{product.name}</h3>
                          <p className="text-xs text-[#666057]">
                            {product.weight} • Origin: {product.origin}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {product.farmerSharePct !== null && product.farmerSharePct !== undefined && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EBF3E8] text-[#1E4620] border border-[#B7D7B2]">
                              <Sparkles className="w-3 h-3" /> {product.farmerSharePct}% to Farmer
                            </span>
                          )}
                          {product.isSpoiled && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                              <AlertTriangle className="w-3 h-3" /> Spoilage Markdown
                            </span>
                          )}
                        </div>

                        {product.spoilageRemarks?.length > 0 && (
                          <p className="text-[11px] text-amber-800 bg-amber-50/80 border border-amber-200 rounded-xl px-2.5 py-1.5">
                            Remark: “{product.spoilageRemarks[0].remark}”
                          </p>
                        )}
                      </div>

                      <div className="space-y-2.5 pt-2 border-t border-[#FAF7F0]">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-baseline flex-wrap gap-1.5">
                              <span className="text-lg font-extrabold font-mono text-[#3D4E2A]">
                                {formatRateInr(product.pricePaise, product.quantityKg)}
                              </span>
                              {product.originalPricePaise && (
                                <span className="text-xs font-mono text-[#8C8275] line-through">
                                  {formatRateInr(product.originalPricePaise, product.quantityKg)}
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] font-mono text-[#666057] block">
                              Lot ({product.weight}): {formatInr(product.pricePaise)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onInspectOrigin && onInspectOrigin(product.batchId)}
                            className="text-xs font-bold text-[#3D4E2A] hover:underline flex items-center gap-1 cursor-pointer mt-1"
                          >
                            <QrCode className="w-3.5 h-3.5" /> Trace
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <button
                            type="button"
                            disabled={inCart}
                            onClick={() => handleAddToCart(product)}
                            className="py-2 rounded-xl bg-[#FAF7F0] hover:bg-[#F4F5E6] border border-[#E6E1D5] font-bold text-[#2D2620] cursor-pointer disabled:opacity-50"
                          >
                            {inCart ? 'In Cart' : 'Add to Cart'}
                          </button>
                          <button
                            type="button"
                            disabled={checkingOut}
                            onClick={() => handleCheckout([product])}
                            className="py-2 rounded-xl bg-[#3D4E2A] hover:bg-[#2A371B] text-white font-extrabold cursor-pointer disabled:opacity-60"
                          >
                            Buy Now (INR)
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Inline Smart-Contract INR Checkout Cart */}
        {cartItems.length > 0 && (
          <div className="lg:col-span-4 bg-white rounded-3xl border border-[#C2CBAD] p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-[#2D2620] flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-[#3D4E2A]" />
                <span>INR Wallet Checkout ({cartItems.length})</span>
              </h2>
            </div>

            <div className="space-y-2">
              {cartItems.map((item) => (
                <div
                  key={item.batchId}
                  className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-white border border-[#E6E1D5] p-1 flex-shrink-0 flex items-center justify-center">
                      <img
                        src={getProduceImage(item)}
                        alt={item.name}
                        onError={(e) => { e.currentTarget.src = resolveCategoryImage(item.category); }}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="font-extrabold text-[#2D2620] truncate">{item.name}</div>
                      <div className="font-mono text-[#666057]">
                        {item.batchId} • {formatRateInr(item.pricePaise, item.quantityKg)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="font-mono font-extrabold text-[#3D4E2A]">
                      {formatInr(item.pricePaise)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCartItems((prev) => prev.filter((c) => c.batchId !== item.batchId))
                      }
                      className="text-red-600 hover:text-red-800 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F4F5E6] border border-[#C2CBAD] space-y-1 text-xs">
              <div className="flex justify-between font-bold text-[#2D2620]">
                <span>Total Payable (INR)</span>
                <span className="font-mono text-base text-[#3D4E2A]">{formatInr(cartTotalPaise)}</span>
              </div>
              <p className="text-[11px] text-[#666057]">
                Atomic on-chain debit from Consumer wallet & credit to Dark Store Manager.
              </p>
            </div>

            <button
              type="button"
              disabled={checkingOut}
              onClick={() => handleCheckout(cartItems)}
              className="w-full py-3 rounded-xl bg-[#3D4E2A] hover:bg-[#2A371B] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
            >
              {checkingOut ? 'Settling On-Chain...' : 'Pay via INR Wallet'}
            </button>
          </div>
        )}
      </div>

      {/* Purchased Deliveries with Produce Images + Optional Consumer Delivery Spoilage Reporting */}
      <div className="bg-white rounded-3xl border border-[#E6E1D5] p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-[#2D2620]">
              Recent Purchased Orders ({orders.length})
            </h2>
            <p className="text-xs text-[#666057]">
              Inspect verified origin passport or log a post-delivery spoilage remark on-chain
            </p>
          </div>
        </div>

        {orders.length === 0 ? (
          <p className="text-xs text-[#666057]">No completed consumer purchases yet.</p>
        ) : (
          <div className="space-y-3">
            {orders.slice(0, 5).map((ord) => (
              <div
                key={ord.id}
                className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#E6E1D5] space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-white border border-[#E6E1D5] p-1.5 flex items-center justify-center flex-shrink-0">
                      <img
                        src={getProduceImage(ord)}
                        alt={ord.cropName}
                        onError={(e) => { e.currentTarget.src = resolveCategoryImage(ord.category); }}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-extrabold text-[#2D2620] bg-white border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                          {ord.batchId}
                        </span>
                        <span className="text-sm font-extrabold text-[#2D2620]">{ord.cropName}</span>
                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#E8F5E9] text-[#1E7E34] border border-[#B7DFBE]">
                          SOLD
                        </span>
                      </div>
                      <p className="text-[#666057]">
                        Origin: {ord.origin} • Rate:{' '}
                        <strong className="font-mono text-[#3D4E2A]">
                          {formatRateInr(ord.totalPaise, ord.quantityKg)}
                        </strong>{' '}
                        <span className="font-mono">
                          (Paid {formatInr(ord.totalPaise)} for {Math.round(ord.quantityKg || 0)} kg)
                        </span>{' '}
                        • {ord.date}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onInspectOrigin && onInspectOrigin(ord.batchId)}
                      className="px-3 py-1.5 rounded-xl bg-white border border-[#E6E1D5] hover:bg-[#F4F5E6] font-bold text-[#2D2620] cursor-pointer"
                    >
                      Origin & QR Trace
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSpoilageOrderId((cur) => (cur === ord.batchId ? null : ord.batchId))
                      }
                      className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300 hover:bg-amber-100 font-bold text-amber-900 cursor-pointer"
                    >
                      Report Delivery Spoilage
                    </button>
                  </div>
                </div>

                {spoilageOrderId === ord.batchId && (
                  <div className="p-3.5 rounded-xl bg-white border border-amber-200 flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      step="any"
                      min="0.1"
                      max="100"
                      value={spoilagePct}
                      onChange={(e) => setSpoilagePct(e.target.value)}
                      className="w-20 px-2.5 py-2 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5] font-mono font-bold"
                      placeholder="%"
                    />
                    <input
                      type="text"
                      value={spoilageRemark}
                      onChange={(e) => setSpoilageRemark(e.target.value)}
                      placeholder="Describe delivery damage or spoilage..."
                      className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E6E1D5]"
                    />
                    <button
                      type="button"
                      disabled={spoilageBusy}
                      onClick={() => handleLogDeliverySpoilage(ord.batchId)}
                      className="px-4 py-2 rounded-xl bg-[#B85C38] hover:bg-[#9E4D1B] text-white font-extrabold cursor-pointer disabled:opacity-60"
                    >
                      {spoilageBusy ? 'Submitting...' : 'Submit Remark On-Chain'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
