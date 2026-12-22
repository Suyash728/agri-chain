import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ShoppingBag,
  Search,
  CheckCircle2,
  QrCode,
  AlertTriangle,
  Wallet,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/api';
import { formatInr } from '../../Farmer/utils/format';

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

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => String(p.category || '').toLowerCase()).filter(Boolean)));
    return ['all', ...unique];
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
      {/* Live Consumer INR Wallet Banner + Search */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center bg-white rounded-3xl border border-[#E6E1D5] p-5 shadow-xs">
        <div className="lg:col-span-5 flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#3D4E2A] text-white flex items-center justify-center flex-shrink-0">
            <Wallet className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#666057] block">
              Available INR Wallet Balance
            </span>
            <span className="text-2xl font-extrabold font-mono text-[#2D2620]">
              {walletBalancePaise !== null && walletBalancePaise !== undefined
                ? formatInr(walletBalancePaise)
                : '₹ 0.00'}
            </span>
          </div>
        </div>

        <div className="lg:col-span-7 flex flex-col sm:flex-row gap-2.5">
          <div className="flex-1 flex items-center gap-2 bg-[#FAF7F0] border border-[#E6E1D5] rounded-xl px-3.5 py-2.5">
            <Search className="w-4 h-4 text-[#666057]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search farm produce, Batch ID, or origin farm..."
              className="w-full text-xs text-[#2D2620] bg-transparent focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-2 rounded-xl text-xs font-bold capitalize cursor-pointer transition-colors ${
                  selectedCategory === cat
                    ? 'bg-[#3D4E2A] text-white'
                    : 'bg-[#FAF7F0] text-[#666057] border border-[#E6E1D5] hover:bg-[#F4F5E6]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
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
                    className="bg-white rounded-2xl border border-[#E6E1D5] p-4 shadow-xs flex flex-col justify-between space-y-4 hover:border-[#556B2F] transition-colors"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-extrabold text-[#2D2620] bg-[#FAF7F0] border border-[#E6E1D5] px-2 py-0.5 rounded-md">
                          {product.batchId}
                        </span>
                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#F4F5E6] text-[#3D4E2A] border border-[#C2CBAD]">
                          {product.status}
                        </span>
                      </div>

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
                      <div className="flex items-baseline justify-between">
                        <div>
                          <span className="text-lg font-extrabold font-mono text-[#3D4E2A]">
                            {formatInr(product.pricePaise)}
                          </span>
                          {product.originalPricePaise && (
                            <span className="text-xs font-mono text-[#8C8275] line-through ml-2">
                              {formatInr(product.originalPricePaise)}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onInspectOrigin && onInspectOrigin(product.batchId)}
                          className="text-xs font-bold text-[#3D4E2A] hover:underline flex items-center gap-1 cursor-pointer"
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
                  <div>
                    <div className="font-extrabold text-[#2D2620]">{item.name}</div>
                    <div className="font-mono text-[#666057]">{item.batchId}</div>
                  </div>
                  <div className="flex items-center gap-2">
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

      {/* Purchased Deliveries + Optional Consumer Delivery Spoilage Reporting */}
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
                  <div className="space-y-0.5">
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
                      Origin: {ord.origin} • Paid:{' '}
                      <strong className="font-mono text-[#3D4E2A]">
                        {formatInr(ord.totalPaise)}
                      </strong>{' '}
                      • {ord.date}
                    </p>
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
