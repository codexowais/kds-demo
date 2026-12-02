'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import {
  LayoutGrid,
  BarChart3,
  QrCode,
  Palette,
  LogOut,
  Printer,
  ExternalLink,
  RefreshCw,
  Check,
  Store,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatPaise, type BrandConfig } from '@/lib/types';

interface AdminItem {
  id: string;
  name: string;
  price_paise: number;
  is_available: boolean;
  category_name: string;
}

interface AdminTable {
  id: string;
  label: string;
  signedUrl: string;
}

interface SalesSummary {
  order_count: number;
  revenue_paise: number;
  avg_order_value_paise: number;
}

interface TopItem {
  item_name: string;
  quantity_sold: number;
  revenue_paise: number;
}

interface HourlyRevenue {
  hour_of_day: number;
  order_count: number;
  revenue_paise: number;
}

interface AdminDashboardProps {
  tenantId: string;
  initialTenantName: string;
  initialBrand: BrandConfig;
  staffName: string;
  initialItems: AdminItem[];
  tables: AdminTable[];
  initialSales: SalesSummary;
  initialTopItems: TopItem[];
  initialHourly: HourlyRevenue[];
}

const COLOR_PRESETS = [
  { name: 'Espresso Rust', primary: '#8B3A1E', accent: '#D97706' },
  { name: 'Matcha Forest', primary: '#2D5A3C', accent: '#84A98C' },
  { name: 'Midnight Roast', primary: '#1E293B', accent: '#F59E0B' },
  { name: 'Berry Hibiscus', primary: '#881337', accent: '#FB7185' },
];

export default function AdminDashboard({
  tenantId,
  initialTenantName,
  initialBrand,
  staffName,
  initialItems,
  tables,
  initialSales,
  initialTopItems,
  initialHourly,
}: AdminDashboardProps) {
  const router = useRouter();
  const [tab, setTab] = useState<'menu' | 'sales' | 'qr' | 'brand'>('menu');

  // Menu state
  const [items, setItems] = useState<AdminItem[]>(initialItems);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Sales state
  const [sales, setSales] = useState<SalesSummary>(initialSales);
  const [topItems, setTopItems] = useState<TopItem[]>(initialTopItems);
  const [hourly, setHourly] = useState<HourlyRevenue[]>(initialHourly);
  const [refreshingSales, setRefreshingSales] = useState(false);

  // QR codes
  const [qrImages, setQrImages] = useState<Record<string, string>>({});

  // Brand state
  const [cafeName, setCafeName] = useState(initialTenantName);
  const [brand, setBrand] = useState<BrandConfig>(initialBrand);
  const [savingBrand, setSavingBrand] = useState(false);
  const [brandSaved, setBrandSaved] = useState(false);

  useEffect(() => {
    let active = true;
    async function generateQrs() {
      const origin = window.location.origin;
      const entries: Record<string, string> = {};
      for (const t of tables) {
        const fullUrl = t.signedUrl.startsWith('http') ? t.signedUrl : `${origin}${t.signedUrl}`;
        entries[t.id] = await QRCode.toDataURL(fullUrl, {
          width: 240,
          margin: 1,
          color: { dark: '#231915', light: '#FFFFFF' },
        });
      }
      if (active) setQrImages(entries);
    }
    generateQrs();
    return () => {
      active = false;
    };
  }, [tables]);

  const toggleAvailability = async (item: AdminItem) => {
    setTogglingId(item.id);
    const nextVal = !item.is_available;
    // Optimistic update
    setItems((prev) =>
      prev.map((it) => (it.id === item.id ? { ...it, is_available: nextVal } : it))
    );

    const supabase = createClient();
    const { error } = await supabase
      .from('items')
      .update({ is_available: nextVal })
      .eq('id', item.id)
      .eq('tenant_id', tenantId);

    if (error) {
      // Revert on failure
      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, is_available: !nextVal } : it))
      );
    }
    setTogglingId(null);
  };

  const refreshSales = async () => {
    setRefreshingSales(true);
    const supabase = createClient();
    const todayIst = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
    }).format(new Date());

    const [{ data: sumRow }, { data: topRows }, { data: hrRows }] = await Promise.all([
      supabase
        .from('v_daily_sales_summary')
        .select('order_count, revenue_paise, avg_order_value_paise')
        .eq('tenant_id', tenantId)
        .eq('order_date', todayIst)
        .maybeSingle(),
      supabase
        .from('v_top_items_today')
        .select('item_name, quantity_sold, revenue_paise')
        .eq('tenant_id', tenantId)
        .order('quantity_sold', { ascending: false })
        .limit(6),
      supabase
        .from('v_hourly_revenue_today')
        .select('hour_of_day, order_count, revenue_paise')
        .eq('tenant_id', tenantId)
        .order('hour_of_day'),
    ]);

    setSales(
      sumRow || { order_count: 0, revenue_paise: 0, avg_order_value_paise: 0 }
    );
    setTopItems((topRows || []) as TopItem[]);
    setHourly((hrRows || []) as HourlyRevenue[]);
    setRefreshingSales(false);
  };

  const saveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBrand(true);
    setBrandSaved(false);
    const supabase = createClient();
    const { error } = await supabase
      .from('tenants')
      .update({ name: cafeName.trim() || initialTenantName, brand })
      .eq('id', tenantId);

    setSavingBrand(false);
    if (!error) {
      setBrandSaved(true);
      setTimeout(() => setBrandSaved(false), 2500);
    }
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.refresh();
  };

  const maxHourlyRevenue = Math.max(1, ...hourly.map((h) => Number(h.revenue_paise)));

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231915]">
      {/* Header (hidden when printing QR sheet) */}
      <header className="print:hidden border-b border-[#E7DFD3] bg-white px-4 py-3.5">
        <div className="mx-auto max-w-5xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="h-10 w-10 rounded-xl text-white font-bold flex items-center justify-center"
              style={{ backgroundColor: brand.primaryColor }}
            >
              <Store className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-bold text-base">{cafeName} · Manager</h1>
              <p className="text-xs text-[#6E5D53]">{staffName}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-10 px-3 rounded-xl border border-[#E7DFD3] bg-[#FAF6F0] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#F3ECE2] transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto max-w-5xl mt-3 flex gap-2 overflow-x-auto">
          {[
            { id: 'menu', label: 'Menu & Stock', icon: LayoutGrid },
            { id: 'sales', label: 'Sales', icon: BarChart3 },
            { id: 'qr', label: 'Tables & QR', icon: QrCode },
            { id: 'brand', label: 'Brand Settings', icon: Palette },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`min-h-10 shrink-0 rounded-xl px-4 py-2 text-xs font-semibold flex items-center gap-2 transition ${
                  active
                    ? 'bg-[#231915] text-white'
                    : 'bg-[#FAF6F0] text-[#5C4D44] border border-[#E7DFD3] hover:bg-[#F3ECE2]'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-5xl p-4 sm:p-6">
        {/* TAB 1: MENU & STOCK */}
        {tab === 'menu' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-lg">Live Menu Availability</h2>
                <p className="text-xs text-[#6E5D53]">
                  Toggling an item broadcasts instantly to every open customer menu.
                </p>
              </div>
            </div>

            <div className="rounded-3xl bg-white border border-[#E7DFD3] divide-y divide-[#F0E9DF] overflow-hidden">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="px-4 py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-sm truncate">{item.name}</p>
                      <span className="rounded-full bg-[#FAF6F0] border border-[#E7DFD3] px-2 py-0.5 text-[11px] text-[#6E5D53]">
                        {item.category_name}
                      </span>
                    </div>
                    <p className="text-xs text-[#6E5D53] tabular-nums mt-0.5">
                      {formatPaise(item.price_paise)}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={togglingId === item.id}
                    onClick={() => toggleAvailability(item)}
                    className={`min-h-10 min-w-28 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                      item.is_available
                        ? 'bg-emerald-100 text-emerald-900 border border-emerald-300 hover:bg-emerald-200'
                        : 'bg-stone-200 text-stone-700 border border-stone-300 hover:bg-stone-300'
                    }`}
                  >
                    {item.is_available ? 'In Stock' : 'Out of Stock'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 2: SALES */}
        {tab === 'sales' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-lg">Today&apos;s Sales (IST)</h2>
                <p className="text-xs text-[#6E5D53]">
                  Computed directly from Postgres views on paid & active orders.
                </p>
              </div>
              <button
                type="button"
                onClick={refreshSales}
                disabled={refreshingSales}
                className="min-h-10 rounded-xl border border-[#D8CCBC] bg-white px-3.5 text-xs font-semibold flex items-center gap-1.5 hover:bg-[#F5EFE6]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshingSales ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl bg-white border border-[#E7DFD3] p-5">
                <p className="text-xs font-medium text-[#6E5D53]">Today&apos;s Revenue</p>
                <p className="text-2xl font-bold tabular-nums mt-1">
                  {formatPaise(Number(sales.revenue_paise || 0))}
                </p>
              </div>
              <div className="rounded-2xl bg-white border border-[#E7DFD3] p-5">
                <p className="text-xs font-medium text-[#6E5D53]">Orders Paid</p>
                <p className="text-2xl font-bold tabular-nums mt-1">
                  {sales.order_count || 0}
                </p>
              </div>
              <div className="rounded-2xl bg-white border border-[#E7DFD3] p-5">
                <p className="text-xs font-medium text-[#6E5D53]">Avg Order Value</p>
                <p className="text-2xl font-bold tabular-nums mt-1">
                  {formatPaise(Number(sales.avg_order_value_paise || 0))}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Top Items */}
              <div className="rounded-3xl bg-white border border-[#E7DFD3] p-5 space-y-3">
                <h3 className="font-bold text-sm">Top Items Today</h3>
                {topItems.length === 0 ? (
                  <p className="text-xs text-[#8C7A6B] py-6 text-center">
                    No paid orders yet today.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {topItems.map((it) => (
                      <div
                        key={it.item_name}
                        className="flex items-center justify-between text-sm border-b border-[#F5EFE6] pb-2 last:border-0"
                      >
                        <div>
                          <p className="font-medium">{it.item_name}</p>
                          <p className="text-xs text-[#6E5D53]">{it.quantity_sold} sold</p>
                        </div>
                        <p className="font-semibold tabular-nums">
                          {formatPaise(Number(it.revenue_paise))}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Hourly Revenue Bar Chart */}
              <div className="rounded-3xl bg-white border border-[#E7DFD3] p-5 space-y-3">
                <h3 className="font-bold text-sm">Revenue by Hour (IST)</h3>
                {hourly.length === 0 ? (
                  <p className="text-xs text-[#8C7A6B] py-6 text-center">
                    Hourly breakdown appears once orders are paid.
                  </p>
                ) : (
                  <div className="space-y-2.5 pt-1">
                    {hourly.map((h) => {
                      const pct = Math.max(
                        6,
                        Math.round((Number(h.revenue_paise) / maxHourlyRevenue) * 100)
                      );
                      return (
                        <div key={h.hour_of_day} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-medium tabular-nums">
                              {String(h.hour_of_day).padStart(2, '0')}:00
                            </span>
                            <span className="text-[#6E5D53] tabular-nums">
                              {formatPaise(Number(h.revenue_paise))} ({h.order_count})
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-[#F3ECE2] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: brand.primaryColor,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: TABLES & QR SHEET */}
        {tab === 'qr' && (
          <div className="space-y-4">
            <div className="print:hidden flex items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-lg">Table QR Codes</h2>
                <p className="text-xs text-[#6E5D53]">
                  Signed with HMAC-SHA256 (16-char base64url). Print and place on tables.
                </p>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-11 rounded-xl bg-[#231915] text-white px-4 text-xs font-semibold flex items-center gap-2 hover:opacity-90"
              >
                <Printer className="h-4 w-4" />
                Print QR Sheet
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 print:grid-cols-2">
              {tables.map((t) => (
                <div
                  key={t.id}
                  className="rounded-3xl bg-white border border-[#E7DFD3] p-5 flex flex-col items-center text-center space-y-3 break-inside-avoid"
                >
                  <span
                    className="rounded-full px-3 py-1 text-xs font-bold text-white"
                    style={{ backgroundColor: brand.primaryColor }}
                  >
                    {cafeName} · Table {t.label}
                  </span>

                  {qrImages[t.id] ? (
                    <img
                      src={qrImages[t.id]}
                      alt={`QR for Table ${t.label}`}
                      className="h-44 w-44 rounded-xl border border-[#F0E9DF]"
                    />
                  ) : (
                    <div className="h-44 w-44 rounded-xl bg-[#FAF6F0] animate-pulse" />
                  )}

                  <p className="text-xs text-[#6E5D53]">Scan to order & pay at your table</p>

                  <a
                    href={t.signedUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="print:hidden inline-flex items-center gap-1 text-xs font-semibold text-[#8B3A1E] hover:underline"
                  >
                    Open signed link
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: BRAND SETTINGS */}
        {tab === 'brand' && (
          <form onSubmit={saveBrand} className="max-w-lg space-y-5">
            <div>
              <h2 className="font-bold text-lg">White-Label Brand Settings</h2>
              <p className="text-xs text-[#6E5D53]">
                Changes broadcast live to the customer menu to demonstrate multi-tenant white-labeling.
              </p>
            </div>

            <div className="rounded-3xl bg-white border border-[#E7DFD3] p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#5C4D44]">Cafe Name</label>
                <input
                  type="text"
                  value={cafeName}
                  onChange={(e) => setCafeName(e.target.value)}
                  className="w-full min-h-11 rounded-xl border border-[#D8CCBC] bg-[#FAF6F0] px-3.5 text-sm outline-none focus:border-[#8B3A1E]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#5C4D44]">Tagline</label>
                <input
                  type="text"
                  value={brand.tagline}
                  onChange={(e) => setBrand({ ...brand, tagline: e.target.value })}
                  className="w-full min-h-11 rounded-xl border border-[#D8CCBC] bg-[#FAF6F0] px-3.5 text-sm outline-none focus:border-[#8B3A1E]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#5C4D44]">Logo Monogram</label>
                  <input
                    type="text"
                    maxLength={2}
                    value={brand.logoText}
                    onChange={(e) => setBrand({ ...brand, logoText: e.target.value })}
                    className="w-full min-h-11 rounded-xl border border-[#D8CCBC] bg-[#FAF6F0] px-3.5 text-sm outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#5C4D44]">Logo URL (optional)</label>
                  <input
                    type="url"
                    value={brand.logoUrl || ''}
                    onChange={(e) =>
                      setBrand({ ...brand, logoUrl: e.target.value.trim() || null })
                    }
                    placeholder="https://..."
                    className="w-full min-h-11 rounded-xl border border-[#D8CCBC] bg-[#FAF6F0] px-3.5 text-sm outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-[#5C4D44]">
                  Theme Color Presets
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {COLOR_PRESETS.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() =>
                        setBrand({ ...brand, primaryColor: p.primary, accentColor: p.accent })
                      }
                      className="min-h-10 rounded-xl border border-[#E7DFD3] px-3 flex items-center gap-2 text-xs font-medium hover:bg-[#FAF6F0]"
                    >
                      <span
                        className="h-4 w-4 rounded-full shrink-0"
                        style={{ backgroundColor: p.primary }}
                      />
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#5C4D44]">Primary Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={brand.primaryColor}
                      onChange={(e) => setBrand({ ...brand, primaryColor: e.target.value })}
                      className="h-11 w-14 rounded-lg border border-[#D8CCBC] bg-white p-1"
                    />
                    <span className="text-xs font-mono">{brand.primaryColor}</span>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#5C4D44]">Accent Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={brand.accentColor}
                      onChange={(e) => setBrand({ ...brand, accentColor: e.target.value })}
                      className="h-11 w-14 rounded-lg border border-[#D8CCBC] bg-white p-1"
                    />
                    <span className="text-xs font-mono">{brand.accentColor}</span>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingBrand}
                className="w-full min-h-12 rounded-2xl text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
                style={{ backgroundColor: brand.primaryColor }}
              >
                {brandSaved ? (
                  <>
                    <Check className="h-4 w-4" />
                    Saved & Broadcast Live!
                  </>
                ) : savingBrand ? (
                  'Saving...'
                ) : (
                  'Save & Restyle Live Menus'
                )}
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
