'use client';

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  ShoppingBag,
  Plus,
  Minus,
  X,
  CheckCircle2,
  Clock,
  Coffee,
  Bell,
  ChevronRight,
  Trash2,
  Sparkles,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  BrandConfig,
  Category,
  GST_RATE,
  MenuItem,
  ModifierGroup,
  OrderStatus,
  TenantInfo,
  formatPaise,
} from '@/lib/types';

interface CartLine {
  uid: string;
  item: MenuItem;
  quantity: number;
  modifierIds: string[];
  modifierNames: string[];
  unitPricePaise: number;
  notes: string;
}

interface TrackedOrder {
  id: string;
  status: OrderStatus;
  subtotal_paise: number;
  tax_paise: number;
  total_paise: number;
  notes: string;
  created_at: string;
  paid_at: string | null;
  table_label: string;
  items: Array<{
    id: string;
    item_name: string;
    unit_price_paise: number;
    quantity: number;
    line_total_paise: number;
    notes: string;
    order_item_modifiers: Array<{
      id: string;
      modifier_name: string;
      price_delta_paise: number;
    }>;
  }>;
}

interface OrderAppProps {
  initialTenant: TenantInfo;
  tableId: string;
  tableLabel: string;
  sig: string;
  categories: Category[];
  initialItems: MenuItem[];
  modifierGroups: ModifierGroup[];
  initialTrackedOrder?: TrackedOrder | null;
  initialOrderToken?: string | null;
}

const STATUS_STEPS: Array<{ key: OrderStatus; label: string; sub: string }> = [
  { key: 'new', label: 'Received', sub: 'Sent to the espresso bar' },
  { key: 'preparing', label: 'Preparing', sub: 'Your order is being crafted' },
  { key: 'ready', label: 'Ready', sub: 'Coming to your table now' },
];

export default function OrderApp({
  initialTenant,
  tableId,
  tableLabel,
  sig,
  categories,
  initialItems,
  modifierGroups,
  initialTrackedOrder = null,
  initialOrderToken = null,
}: OrderAppProps) {
  const router = useRouter();
  const [tenant, setTenant] = useState<TenantInfo>(initialTenant);
  const [items, setItems] = useState<MenuItem[]>(initialItems);
  const [activeCategoryId, setActiveCategoryId] = useState<string>(categories[0]?.id ?? '');

  // Item modifier sheet state
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [sheetQty, setSheetQty] = useState(1);
  const [sheetMods, setSheetMods] = useState<Record<string, string[]>>({});
  const [sheetNotes, setSheetNotes] = useState('');

  // Cart & Drawer state
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [orderNotes, setOrderNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Live order tracking state
  const [trackedOrder, setTrackedOrder] = useState<TrackedOrder | null>(initialTrackedOrder);
  const [orderToken, setOrderToken] = useState<string | null>(initialOrderToken);

  useEffect(() => {
    setTrackedOrder(initialTrackedOrder);
    setOrderToken(initialOrderToken);
    if (initialTrackedOrder) {
      setCart([]);
      setCartOpen(false);
      setSubmitting(false);
    }
  }, [initialTrackedOrder, initialOrderToken]);

  const brand: BrandConfig = tenant.brand;
  const primaryColor = brand?.primaryColor || '#8B3A1E';
  const accentColor = brand?.accentColor || '#D97706';

  const groupMap = useMemo(
    () => new Map(modifierGroups.map((g) => [g.id, g])),
    [modifierGroups]
  );

  // Subscribe to tenant:{id}:menu for live out-of-stock & brand restyling
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`tenant:${tenant.id}:menu`, { config: { private: true } })
      .on('broadcast', { event: 'menu_updated' }, ({ payload }) => {
        if (!payload?.id) return;
        setItems((prev) =>
          prev.map((it) =>
            it.id === payload.id
              ? {
                  ...it,
                  is_available:
                    typeof payload.is_available === 'boolean'
                      ? payload.is_available
                      : it.is_available,
                  price_paise:
                    typeof payload.price_paise === 'number'
                      ? payload.price_paise
                      : it.price_paise,
                  name: payload.name || it.name,
                }
              : it
          )
        );
      })
      .on('broadcast', { event: 'brand_updated' }, ({ payload }) => {
        if (!payload) return;
        setTenant((prev) => ({
          ...prev,
          name: payload.name || prev.name,
          brand: payload.brand || prev.brand,
        }));
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [tenant.id]);

  const trackedOrderId = trackedOrder?.id;

  // Fetch order status (used on mount and 5s polling fallback)
  const refreshTrackedOrder = useCallback(async () => {
    if (!trackedOrderId || !orderToken) return;
    try {
      const res = await fetch(
        `/api/orders/${trackedOrderId}?token=${encodeURIComponent(orderToken)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = await res.json();
      setTrackedOrder(data);
    } catch {
      // Ignore transient network errors; next poll or broadcast will recover
    }
  }, [trackedOrderId, orderToken]);

  // Subscribe to order:{id} private channel + 5s polling fallback
  useEffect(() => {
    if (!trackedOrderId || !orderToken) return;

    const supabase = createClient({ 'x-order-token': orderToken });
    const channel = supabase
      .channel(`order:${trackedOrderId}`, { config: { private: true } })
      .on('broadcast', { event: 'order_updated' }, ({ payload }) => {
        if (!payload?.status) return;
        setTrackedOrder((prev) =>
          prev
            ? {
                ...prev,
                status: payload.status,
                paid_at: payload.paid_at ?? prev.paid_at,
              }
            : prev
        );
      })
      .subscribe();

    const interval = setInterval(() => {
      refreshTrackedOrder();
    }, 5000);

    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [trackedOrderId, orderToken, refreshTrackedOrder]);

  // Open modifier sheet with sensible defaults (first option for required single-select)
  const openItemSheet = (item: MenuItem) => {
    if (!item.is_available) return;
    const defaults: Record<string, string[]> = {};
    for (const gId of item.modifier_group_ids) {
      const group = groupMap.get(gId);
      if (!group) continue;
      const availableMods = group.modifiers.filter((m) => m.is_available);
      if (group.min_select > 0 && availableMods.length > 0) {
        defaults[gId] = availableMods.slice(0, group.min_select).map((m) => m.id);
      } else {
        defaults[gId] = [];
      }
    }
    setSheetMods(defaults);
    setSheetQty(1);
    setSheetNotes('');
    setSelectedItem(item);
  };

  const toggleModifier = (group: ModifierGroup, modId: string) => {
    setSheetMods((prev) => {
      const current = prev[group.id] || [];
      if (group.max_select === 1) {
        return { ...prev, [group.id]: [modId] };
      }
      if (current.includes(modId)) {
        if (current.length <= group.min_select) return prev;
        return { ...prev, [group.id]: current.filter((id) => id !== modId) };
      }
      if (current.length >= group.max_select) {
        return { ...prev, [group.id]: [...current.slice(1), modId] };
      }
      return { ...prev, [group.id]: [...current, modId] };
    });
  };

  const sheetUnitPrice = useMemo(() => {
    if (!selectedItem) return 0;
    let delta = 0;
    for (const gId of selectedItem.modifier_group_ids) {
      const group = groupMap.get(gId);
      if (!group) continue;
      const chosen = sheetMods[gId] || [];
      for (const mId of chosen) {
        const mod = group.modifiers.find((m) => m.id === mId);
        if (mod) delta += mod.price_delta_paise;
      }
    }
    return selectedItem.price_paise + delta;
  }, [selectedItem, sheetMods, groupMap]);

  const sheetValid = useMemo(() => {
    if (!selectedItem) return false;
    for (const gId of selectedItem.modifier_group_ids) {
      const group = groupMap.get(gId);
      if (!group) continue;
      const count = (sheetMods[gId] || []).length;
      if (count < group.min_select || count > group.max_select) return false;
    }
    return true;
  }, [selectedItem, sheetMods, groupMap]);

  const addToCart = () => {
    if (!selectedItem || !sheetValid) return;
    const modIds: string[] = [];
    const modNames: string[] = [];
    for (const gId of selectedItem.modifier_group_ids) {
      const group = groupMap.get(gId);
      if (!group) continue;
      for (const mId of sheetMods[gId] || []) {
        const mod = group.modifiers.find((m) => m.id === mId);
        if (mod) {
          modIds.push(mod.id);
          modNames.push(mod.name);
        }
      }
    }

    setCart((prev) => [
      ...prev,
      {
        uid: `${selectedItem.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        item: selectedItem,
        quantity: sheetQty,
        modifierIds: modIds,
        modifierNames: modNames,
        unitPricePaise: sheetUnitPrice,
        notes: sheetNotes.trim(),
      },
    ]);
    setSelectedItem(null);
  };

  const updateCartQty = (uid: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((line) =>
          line.uid === uid ? { ...line, quantity: line.quantity + delta } : line
        )
        .filter((line) => line.quantity > 0)
    );
  };

  const cartCount = cart.reduce((acc, l) => acc + l.quantity, 0);
  const cartSubtotal = cart.reduce((acc, l) => acc + l.unitPricePaise * l.quantity, 0);
  const cartTax = Math.round(cartSubtotal * GST_RATE);
  const cartTotal = cartSubtotal + cartTax;

  const placeOrder = async () => {
    if (cart.length === 0 || submitting) return;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableId,
          sig,
          notes: orderNotes.trim(),
          items: cart.map((line) => ({
            itemId: line.item.id,
            quantity: line.quantity,
            modifierIds: line.modifierIds,
            notes: line.notes,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || 'Could not place order. Please try again.');
        setSubmitting(false);
        return;
      }

      // Redirect to mock/real payment checkout
      const returnUrl = `/order?table=${encodeURIComponent(tableId)}&sig=${encodeURIComponent(sig)}&order=${encodeURIComponent(data.orderId)}&token=${encodeURIComponent(data.orderToken)}`;
      setSubmitting(false);
      setCartOpen(false);
      router.push(
        `/pay/${data.orderId}?token=${encodeURIComponent(data.orderToken)}&returnUrl=${encodeURIComponent(returnUrl)}`
      );
    } catch {
      setSubmitError('Network error while placing order. Please retry.');
      setSubmitting(false);
    }
  };

  // ============================================================================
  // LIVE ORDER STATUS VIEW
  // ============================================================================
  if (trackedOrder) {
    const activeStepIdx = STATUS_STEPS.findIndex((s) => s.key === trackedOrder.status);
    const isServed = trackedOrder.status === 'served';
    const isCancelled = trackedOrder.status === 'cancelled';

    return (
      <div
        className="min-h-screen bg-[#FAF6F0] text-[#231915]"
        style={
          {
            '--brand-primary': primaryColor,
            '--brand-accent': accentColor,
          } as React.CSSProperties
        }
      >
        <header className="sticky top-0 z-20 border-b border-[#E7DFD3] bg-[#FAF6F0]/95 backdrop-blur px-4 py-3.5">
          <div className="mx-auto flex max-w-md items-center justify-between">
            <div className="flex items-center gap-3">
              {brand.logoUrl ? (
                <img
                  src={brand.logoUrl}
                  alt={tenant.name}
                  className="h-10 w-10 rounded-xl object-cover border border-[#E7DFD3]"
                />
              ) : (
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-white font-bold text-lg shadow-sm"
                  style={{ backgroundColor: primaryColor }}
                >
                  {brand.logoText || tenant.name.slice(0, 1)}
                </div>
              )}
              <div>
                <h1 className="font-semibold text-base leading-tight">{tenant.name}</h1>
                <p className="text-xs text-[#6E5D53]">Table {trackedOrder.table_label}</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              Live
            </span>
          </div>
        </header>

        <main className="mx-auto max-w-md px-4 py-6 space-y-5">
          <div className="rounded-3xl bg-white p-6 shadow-sm border border-[#E7DFD3]">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#8C7A6B]">
                Order #{trackedOrder.id.slice(0, 6).toUpperCase()}
              </span>
              <span className="text-xs text-[#8C7A6B]">
                {new Date(trackedOrder.created_at).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>

            {isCancelled ? (
              <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-red-900">
                <p className="font-semibold">Order Cancelled</p>
                <p className="text-sm mt-1 text-red-700">
                  Please check with our counter staff if you need assistance.
                </p>
              </div>
            ) : isServed ? (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 text-center">
                <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto mb-2" />
                <p className="font-semibold text-lg text-emerald-950">Enjoy your order!</p>
                <p className="text-sm text-emerald-700 mt-1">
                  Served to Table {trackedOrder.table_label}.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {STATUS_STEPS.map((step, idx) => {
                  const done = activeStepIdx > idx;
                  const current = activeStepIdx === idx;
                  return (
                    <div key={step.key} className="flex items-start gap-3.5">
                      <div
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                          done
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : current
                            ? 'text-white border-transparent shadow-sm'
                            : 'border-[#E0D6C8] bg-[#FAF6F0] text-[#A39385]'
                        }`}
                        style={current ? { backgroundColor: primaryColor } : undefined}
                      >
                        {done ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : current ? (
                          step.key === 'ready' ? (
                            <Bell className="h-4 w-4 animate-bounce" />
                          ) : (
                            <Coffee className="h-4 w-4 animate-pulse" />
                          )
                        ) : (
                          <Clock className="h-4 w-4" />
                        )}
                      </div>
                      <div className="flex-1 pt-0.5">
                        <p
                          className={`font-semibold text-sm ${
                            current || done ? 'text-[#231915]' : 'text-[#A39385]'
                          }`}
                        >
                          {step.label}
                        </p>
                        <p className="text-xs text-[#6E5D53]">{step.sub}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Order summary */}
          <div className="rounded-3xl bg-white p-5 shadow-sm border border-[#E7DFD3] space-y-3">
            <h2 className="font-semibold text-sm text-[#231915]">Your Items</h2>
            <div className="divide-y divide-[#F0E9DF]">
              {trackedOrder.items.map((item) => (
                <div key={item.id} className="py-2.5 flex justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">
                      {item.quantity}x {item.item_name}
                    </p>
                    {item.order_item_modifiers?.length > 0 && (
                      <p className="text-xs text-[#6E5D53]">
                        {item.order_item_modifiers.map((m) => m.modifier_name).join(', ')}
                      </p>
                    )}
                    {item.notes && (
                      <p className="text-xs italic text-[#8C7A6B]">Note: {item.notes}</p>
                    )}
                  </div>
                  <p className="text-sm font-medium tabular-nums">
                    {formatPaise(item.line_total_paise)}
                  </p>
                </div>
              ))}
            </div>
            <div className="border-t border-[#E7DFD3] pt-3 space-y-1 text-sm">
              <div className="flex justify-between text-[#6E5D53]">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatPaise(trackedOrder.subtotal_paise)}</span>
              </div>
              <div className="flex justify-between text-[#6E5D53]">
                <span>GST (5%)</span>
                <span className="tabular-nums">{formatPaise(trackedOrder.tax_paise)}</span>
              </div>
              <div className="flex justify-between font-semibold text-base pt-1">
                <span>Total Paid</span>
                <span className="tabular-nums">{formatPaise(trackedOrder.total_paise)}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setTrackedOrder(null);
              setOrderToken(null);
              router.push(`/order?table=${encodeURIComponent(tableId)}&sig=${encodeURIComponent(sig)}`);
            }}
            className="w-full min-h-12 rounded-2xl border border-[#D8CCBC] bg-white px-4 py-3 text-sm font-semibold text-[#231915] hover:bg-[#F5EFE6] transition"
          >
            Order Something Else
          </button>
        </main>
      </div>
    );
  }

  // ============================================================================
  // CUSTOMER MENU VIEW
  // ============================================================================
  const visibleItems = items.filter((it) => it.category_id === activeCategoryId);

  return (
    <div
      className="min-h-screen bg-[#FAF6F0] text-[#231915] pb-28"
      style={
        {
          '--brand-primary': primaryColor,
          '--brand-accent': accentColor,
        } as React.CSSProperties
      }
    >
      {/* Header */}
      <header className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur border-b border-[#E7DFD3]">
        <div className="mx-auto max-w-md px-4 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            {brand.logoUrl ? (
              <img
                src={brand.logoUrl}
                alt={tenant.name}
                className="h-11 w-11 rounded-2xl object-cover border border-[#E7DFD3] shrink-0"
              />
            ) : (
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white font-bold text-xl shadow-sm"
                style={{ backgroundColor: primaryColor }}
              >
                {brand.logoText || tenant.name.slice(0, 1)}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="font-bold text-lg leading-tight truncate">{tenant.name}</h1>
              <p className="text-xs text-[#6E5D53] truncate">{brand.tagline}</p>
            </div>
          </div>
          <div
            className="shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold text-white shadow-sm"
            style={{ backgroundColor: primaryColor }}
          >
            Table {tableLabel}
          </div>
        </div>

        {/* Category Tabs */}
        <div className="mx-auto max-w-md px-4 pb-3 flex gap-2 overflow-x-auto no-scrollbar">
          {categories.map((cat) => {
            const active = cat.id === activeCategoryId;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategoryId(cat.id)}
                className={`min-h-10 shrink-0 rounded-full px-4 py-2 text-sm font-medium transition ${
                  active
                    ? 'text-white shadow-sm'
                    : 'bg-white text-[#5C4D44] border border-[#E7DFD3] hover:bg-[#F3ECE2]'
                }`}
                style={active ? { backgroundColor: primaryColor } : undefined}
              >
                {cat.name}
              </button>
            );
          })}
        </div>
      </header>

      {/* Menu Items */}
      <main className="mx-auto max-w-md px-4 pt-4 space-y-3">
        {visibleItems.length === 0 ? (
          <div className="rounded-3xl bg-white border border-[#E7DFD3] p-8 text-center">
            <Coffee className="h-8 w-8 mx-auto text-[#A39385] mb-2" />
            <p className="font-medium text-sm">No items in this category yet.</p>
          </div>
        ) : (
          visibleItems.map((item) => {
            const soldOut = !item.is_available;
            return (
              <button
                key={item.id}
                type="button"
                disabled={soldOut}
                onClick={() => openItemSheet(item)}
                className={`w-full text-left rounded-2xl border p-4 transition flex items-center justify-between gap-4 min-h-24 ${
                  soldOut
                    ? 'bg-[#F3ECE2]/60 border-[#E7DFD3] opacity-55 cursor-not-allowed'
                    : 'bg-white border-[#E7DFD3] hover:border-[#C9B9A6] active:scale-[0.99] shadow-xs'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-base text-[#231915] truncate">
                      {item.name}
                    </h3>
                    {soldOut && (
                      <span className="shrink-0 rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                        Out of stock
                      </span>
                    )}
                  </div>
                  {item.description && (
                    <p className="text-xs text-[#6E5D53] line-clamp-2">{item.description}</p>
                  )}
                  <p className="text-sm font-bold tabular-nums pt-1" style={{ color: primaryColor }}>
                    {formatPaise(item.price_paise)}
                  </p>
                </div>

                {!soldOut && (
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                    style={{ backgroundColor: primaryColor }}
                    aria-label={`Add ${item.name}`}
                  >
                    <Plus className="h-5 w-5" />
                  </div>
                )}
              </button>
            );
          })
        )}
      </main>

      {/* Sticky Cart Bar */}
      {cartCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-4 bg-gradient-to-t from-[#FAF6F0] via-[#FAF6F0] to-transparent">
          <div className="mx-auto max-w-md">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="w-full min-h-14 rounded-2xl px-5 py-3.5 text-white shadow-lg flex items-center justify-between font-semibold transition active:scale-[0.99]"
              style={{ backgroundColor: primaryColor }}
            >
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="h-5 w-5" />
                <span>
                  {cartCount} {cartCount === 1 ? 'item' : 'items'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="tabular-nums">{formatPaise(cartTotal)}</span>
                <ChevronRight className="h-4 w-4" />
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Item Modifier Sheet */}
      {selectedItem && (
        <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FAF6F0] max-h-[88vh] flex flex-col shadow-2xl border border-[#E7DFD3]">
            <div className="flex items-start justify-between p-5 border-b border-[#E7DFD3]">
              <div>
                <h2 className="font-bold text-lg">{selectedItem.name}</h2>
                <p className="text-xs text-[#6E5D53] mt-0.5">{selectedItem.description}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="h-10 w-10 rounded-full bg-white border border-[#E7DFD3] flex items-center justify-center text-[#5C4D44]"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-5">
              {selectedItem.modifier_group_ids.map((gId) => {
                const group = groupMap.get(gId);
                if (!group) return null;
                const chosen = sheetMods[gId] || [];
                const isSingle = group.max_select === 1;
                return (
                  <div key={group.id} className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-sm">{group.name}</h3>
                      <span className="text-[11px] font-medium text-[#6E5D53] bg-white border border-[#E7DFD3] rounded-full px-2.5 py-0.5">
                        {group.min_select > 0
                          ? `Required · ${isSingle ? 'Pick 1' : `Pick ${group.min_select}-${group.max_select}`}`
                          : `Optional · Up to ${group.max_select}`}
                      </span>
                    </div>
                    <div className="space-y-2">
                      {group.modifiers.map((mod) => {
                        const selected = chosen.includes(mod.id);
                        return (
                          <button
                            key={mod.id}
                            type="button"
                            disabled={!mod.is_available}
                            onClick={() => toggleModifier(group, mod.id)}
                            className={`w-full min-h-12 rounded-xl border px-3.5 py-2.5 flex items-center justify-between text-sm transition ${
                              !mod.is_available
                                ? 'opacity-50 bg-stone-100 border-[#E7DFD3] cursor-not-allowed'
                                : selected
                                ? 'bg-white border-2 font-semibold shadow-xs'
                                : 'bg-white border-[#E7DFD3] text-[#4A3D36]'
                            }`}
                            style={selected ? { borderColor: primaryColor } : undefined}
                          >
                            <span>{mod.name}</span>
                            <span className="text-xs tabular-nums text-[#6E5D53]">
                              {mod.price_delta_paise > 0
                                ? `+${formatPaise(mod.price_delta_paise)}`
                                : 'Included'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#5C4D44]">
                  Special instructions (optional)
                </label>
                <input
                  type="text"
                  value={sheetNotes}
                  onChange={(e) => setSheetNotes(e.target.value)}
                  placeholder="e.g. Extra hot, light ice"
                  maxLength={200}
                  className="w-full min-h-11 rounded-xl border border-[#D8CCBC] bg-white px-3.5 text-sm outline-none focus:border-[#8B3A1E]"
                />
              </div>
            </div>

            <div className="p-4 border-t border-[#E7DFD3] bg-white rounded-b-3xl flex items-center gap-3">
              <div className="flex items-center rounded-xl border border-[#D8CCBC] bg-[#FAF6F0]">
                <button
                  type="button"
                  onClick={() => setSheetQty((q) => Math.max(1, q - 1))}
                  className="h-11 w-11 flex items-center justify-center"
                  aria-label="Decrease quantity"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-7 text-center font-semibold text-sm tabular-nums">
                  {sheetQty}
                </span>
                <button
                  type="button"
                  onClick={() => setSheetQty((q) => Math.min(20, q + 1))}
                  className="h-11 w-11 flex items-center justify-center"
                  aria-label="Increase quantity"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                disabled={!sheetValid}
                onClick={addToCart}
                className="flex-1 min-h-12 rounded-xl text-white font-semibold text-sm px-4 py-3 disabled:opacity-40 transition"
                style={{ backgroundColor: primaryColor }}
              >
                Add · {formatPaise(sheetUnitPrice * sheetQty)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cart Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FAF6F0] max-h-[90vh] flex flex-col shadow-2xl border border-[#E7DFD3]">
            <div className="flex items-center justify-between p-5 border-b border-[#E7DFD3]">
              <div>
                <h2 className="font-bold text-lg">Your Order</h2>
                <p className="text-xs text-[#6E5D53]">Table {tableLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="h-10 w-10 rounded-full bg-white border border-[#E7DFD3] flex items-center justify-center"
                aria-label="Close cart"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              {cart.map((line) => (
                <div
                  key={line.uid}
                  className="rounded-2xl bg-white border border-[#E7DFD3] p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-sm">{line.item.name}</p>
                    {line.modifierNames.length > 0 && (
                      <p className="text-xs text-[#6E5D53] mt-0.5">
                        {line.modifierNames.join(', ')}
                      </p>
                    )}
                    {line.notes && (
                      <p className="text-xs italic text-[#8C7A6B] mt-0.5">
                        &ldquo;{line.notes}&rdquo;
                      </p>
                    )}
                    <p className="text-sm font-semibold tabular-nums mt-1.5">
                      {formatPaise(line.unitPricePaise * line.quantity)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-xl border border-[#E7DFD3] bg-[#FAF6F0]">
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.uid, -1)}
                      className="h-10 w-10 flex items-center justify-center"
                      aria-label="Remove one"
                    >
                      {line.quantity === 1 ? (
                        <Trash2 className="h-4 w-4 text-red-600" />
                      ) : (
                        <Minus className="h-4 w-4" />
                      )}
                    </button>
                    <span className="w-5 text-center text-sm font-semibold tabular-nums">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.uid, 1)}
                      className="h-10 w-10 flex items-center justify-center"
                      aria-label="Add one"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#5C4D44]">
                  Kitchen notes for entire order
                </label>
                <input
                  type="text"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="Allergies, cutlery, or serving preference..."
                  maxLength={300}
                  className="w-full min-h-11 rounded-xl border border-[#D8CCBC] bg-white px-3.5 text-sm outline-none focus:border-[#8B3A1E]"
                />
              </div>

              <div className="rounded-2xl bg-white border border-[#E7DFD3] p-4 space-y-1.5 text-sm">
                <div className="flex justify-between text-[#6E5D53]">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatPaise(cartSubtotal)}</span>
                </div>
                <div className="flex justify-between text-[#6E5D53]">
                  <span>GST (5%)</span>
                  <span className="tabular-nums">{formatPaise(cartTax)}</span>
                </div>
                <div className="flex justify-between font-bold text-base pt-1.5 border-t border-[#F0E9DF]">
                  <span>Total</span>
                  <span className="tabular-nums">{formatPaise(cartTotal)}</span>
                </div>
              </div>

              {submitError && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800">
                  {submitError}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-[#E7DFD3] bg-white rounded-b-3xl">
              <button
                type="button"
                disabled={submitting || cart.length === 0}
                onClick={placeOrder}
                className="w-full min-h-13 rounded-2xl text-white font-semibold text-base py-3.5 px-5 flex items-center justify-center gap-2 disabled:opacity-50 transition shadow-md"
                style={{ backgroundColor: primaryColor }}
              >
                <Sparkles className="h-4 w-4" />
                {submitting ? 'Creating order...' : `Pay ${formatPaise(cartTotal)}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
