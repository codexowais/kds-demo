'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Volume2,
  VolumeX,
  WifiOff,
  Wifi,
  Clock,
  ArrowRight,
  LogOut,
  RefreshCw,
  ChefHat,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { OrderStatus } from '@/lib/types';

export interface KitchenOrder {
  id: string;
  tenant_id: string;
  table_id: string;
  table_label: string;
  status: OrderStatus;
  notes: string;
  created_at: string;
  paid_at: string | null;
  items: Array<{
    id: string;
    item_name: string;
    quantity: number;
    notes: string;
    modifiers: string[];
  }>;
}

interface KitchenBoardProps {
  tenantId: string;
  tenantName: string;
  staffName: string;
  staffEmail: string;
  initialOrders: KitchenOrder[];
}

const COLUMNS: Array<{
  status: 'new' | 'preparing' | 'ready';
  title: string;
  nextStatus: OrderStatus;
  actionLabel: string;
  accent: string;
}> = [
  {
    status: 'new',
    title: 'New',
    nextStatus: 'preparing',
    actionLabel: 'Start Preparing',
    accent: 'border-amber-400 bg-amber-50/40',
  },
  {
    status: 'preparing',
    title: 'Preparing',
    nextStatus: 'ready',
    actionLabel: 'Mark Ready',
    accent: 'border-sky-400 bg-sky-50/40',
  },
  {
    status: 'ready',
    title: 'Ready',
    nextStatus: 'served',
    actionLabel: 'Mark Served',
    accent: 'border-emerald-400 bg-emerald-50/40',
  },
];

function playChime() {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    [587.33, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.12);
      gain.gain.setValueAtTime(0.001, now + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.12);
      osc.stop(now + i * 0.12 + 0.38);
    });
  } catch {
    // Browser autoplay policy may block audio before user gesture
  }
}

export default function KitchenBoard({
  tenantId,
  tenantName,
  staffName,
  staffEmail,
  initialOrders,
}: KitchenBoardProps) {
  const router = useRouter();
  const [orders, setOrders] = useState<KitchenOrder[]>(initialOrders);
  const [muted, setMuted] = useState(false);
  const [connected, setConnected] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [advancingId, setAdvancingId] = useState<string | null>(null);
  const knownIdsRef = useRef<Set<string>>(new Set(initialOrders.map((o) => o.id)));
  const mutedRef = useRef(muted);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  // Tick elapsed timers every 10s
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 10_000);
    return () => clearInterval(t);
  }, []);

  const fetchActiveOrders = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('orders')
      .select(
        `
        id, tenant_id, table_id, status, notes, created_at, paid_at,
        tables ( label ),
        order_items (
          id, item_name, quantity, notes,
          order_item_modifiers ( modifier_name )
        )
      `
      )
      .eq('tenant_id', tenantId)
      .in('status', ['new', 'preparing', 'ready'])
      .order('created_at', { ascending: true });

    if (error || !data) return;

    const mapped: KitchenOrder[] = data.map((o) => ({
      id: o.id,
      tenant_id: o.tenant_id,
      table_id: o.table_id,
      table_label: (o.tables as unknown as { label: string } | null)?.label ?? 'T?',
      status: o.status as OrderStatus,
      notes: o.notes,
      created_at: o.created_at,
      paid_at: o.paid_at,
      items: (o.order_items || []).map((oi) => ({
        id: oi.id,
        item_name: oi.item_name,
        quantity: oi.quantity,
        notes: oi.notes,
        modifiers: (oi.order_item_modifiers || []).map((m) => m.modifier_name),
      })),
    }));

    // Chime if a brand new 'new' order arrived
    const hasNewTicket = mapped.some(
      (o) => o.status === 'new' && !knownIdsRef.current.has(o.id)
    );
    if (hasNewTicket && !mutedRef.current) {
      playChime();
    }
    knownIdsRef.current = new Set(mapped.map((o) => o.id));
    setOrders(mapped);
  }, [tenantId]);

  // Subscribe to private kitchen broadcast channel + refetch on every reconnect
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`tenant:${tenantId}:kitchen`, { config: { private: true } })
      .on('broadcast', { event: 'kitchen_order_updated' }, () => {
        fetchActiveOrders();
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setConnected(true);
          fetchActiveOrders();
        } else if (
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          setConnected(false);
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [tenantId, fetchActiveOrders]);

  const advanceOrder = async (orderId: string, nextStatus: OrderStatus) => {
    setAdvancingId(orderId);
    const supabase = createClient();
    const { error } = await supabase.rpc('transition_order_status', {
      p_order_id: orderId,
      p_to_status: nextStatus,
      p_actor_type: 'staff',
      p_actor_id: staffEmail,
    });

    if (!error) {
      await fetchActiveOrders();
    }
    setAdvancingId(null);
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.refresh();
  };

  const ordersByCol = useMemo(() => {
    const map: Record<'new' | 'preparing' | 'ready', KitchenOrder[]> = {
      new: [],
      preparing: [],
      ready: [],
    };
    for (const o of orders) {
      if (o.status === 'new' || o.status === 'preparing' || o.status === 'ready') {
        map[o.status].push(o);
      }
    }
    return map;
  }, [orders]);

  return (
    <div className="min-h-screen bg-[#1C1613] text-[#F7F2EA] flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-[#332924] bg-[#241C18] px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-[#8B3A1E] flex items-center justify-center shrink-0">
            <ChefHat className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="font-bold text-base truncate">{tenantName} · Kitchen</h1>
            <p className="text-xs text-[#B5A699] truncate">{staffName}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
              connected
                ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                : 'bg-red-950 text-red-300 border border-red-800'
            }`}
          >
            {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {connected ? 'Live' : 'Offline'}
          </span>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="h-10 w-10 rounded-xl border border-[#3A2F29] bg-[#2E241F] flex items-center justify-center hover:bg-[#3A2F29] transition"
            title={muted ? 'Unmute chime' : 'Mute chime'}
            aria-label={muted ? 'Unmute chime' : 'Mute chime'}
          >
            {muted ? <VolumeX className="h-4 w-4 text-[#B5A699]" /> : <Volume2 className="h-4 w-4 text-amber-400" />}
          </button>

          <button
            type="button"
            onClick={fetchActiveOrders}
            className="h-10 w-10 rounded-xl border border-[#3A2F29] bg-[#2E241F] flex items-center justify-center hover:bg-[#3A2F29] transition"
            title="Refresh orders"
            aria-label="Refresh orders"
          >
            <RefreshCw className="h-4 w-4 text-[#B5A699]" />
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            className="h-10 px-3 rounded-xl border border-[#3A2F29] bg-[#2E241F] flex items-center gap-1.5 text-xs font-medium text-[#D6C9BC] hover:bg-[#3A2F29] transition"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      {/* Connection Lost Banner */}
      {!connected && (
        <div className="bg-red-600 text-white px-4 py-2.5 text-xs font-semibold flex items-center justify-center gap-2">
          <WifiOff className="h-4 w-4" />
          Connection lost — attempting to reconnect and refetch active orders...
        </div>
      )}

      {/* 3-Column KDS Board */}
      <main className="flex-1 p-4 grid grid-cols-1 md:grid-cols-3 gap-4 overflow-x-auto">
        {COLUMNS.map((col) => {
          const list = ordersByCol[col.status];
          return (
            <section
              key={col.status}
              className="rounded-2xl bg-[#241C18] border border-[#332924] flex flex-col min-h-[320px]"
            >
              <div className="px-4 py-3 border-b border-[#332924] flex items-center justify-between">
                <h2 className="font-bold text-sm uppercase tracking-wider text-[#E6DDD0]">
                  {col.title}
                </h2>
                <span className="rounded-full bg-[#332924] px-2.5 py-0.5 text-xs font-bold tabular-nums">
                  {list.length}
                </span>
              </div>

              <div className="p-3 space-y-3 flex-1 overflow-y-auto">
                {list.length === 0 ? (
                  <div className="h-40 flex flex-col items-center justify-center text-center text-[#8A7B6E] text-xs px-4">
                    <Sparkles className="h-5 w-5 mb-1.5 opacity-60" />
                    No {col.title.toLowerCase()} tickets right now
                  </div>
                ) : (
                  list.map((order) => {
                    const startTs = new Date(order.paid_at || order.created_at).getTime();
                    const ageMins = Math.max(0, Math.floor((nowMs - startTs) / 60_000));
                    const badgeStyle =
                      ageMins >= 10
                        ? 'bg-red-500/20 text-red-300 border-red-500/40'
                        : ageMins >= 5
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-[#332924] text-[#D6C9BC] border-[#443831]';

                    return (
                      <article
                        key={order.id}
                        className={`rounded-2xl bg-[#2C231E] border-l-4 border border-[#3D312B] p-4 space-y-3 shadow-sm ${col.accent}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded-lg bg-[#8B3A1E] px-2.5 py-1 text-sm font-extrabold text-white">
                              {order.table_label}
                            </span>
                            <span className="text-xs font-mono text-[#B5A699]">
                              #{order.id.slice(0, 6).toUpperCase()}
                            </span>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${badgeStyle}`}
                          >
                            <Clock className="h-3 w-3" />
                            {ageMins}m
                          </span>
                        </div>

                        <ul className="space-y-2 border-t border-[#3D312B] pt-2.5">
                          {order.items.map((item) => (
                            <li key={item.id} className="text-sm">
                              <p className="font-semibold text-[#FAF6F0]">
                                <span className="text-amber-400 mr-1.5">{item.quantity}×</span>
                                {item.item_name}
                              </p>
                              {item.modifiers.length > 0 && (
                                <p className="text-xs text-[#C4B6A8] pl-5">
                                  {item.modifiers.join(' · ')}
                                </p>
                              )}
                              {item.notes && (
                                <p className="text-xs italic text-amber-300 pl-5 mt-0.5">
                                  Note: {item.notes}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>

                        {order.notes && (
                          <div className="rounded-xl bg-amber-950/50 border border-amber-800/60 px-3 py-2 text-xs text-amber-200">
                            <span className="font-semibold">Order note:</span> {order.notes}
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={advancingId === order.id}
                          onClick={() => advanceOrder(order.id, col.nextStatus)}
                          className="w-full min-h-11 rounded-xl bg-[#FAF6F0] text-[#231915] font-bold text-xs px-4 py-2.5 flex items-center justify-center gap-1.5 hover:bg-white active:scale-[0.99] disabled:opacity-50 transition"
                        >
                          {col.nextStatus === 'served' ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                          ) : (
                            <ArrowRight className="h-4 w-4" />
                          )}
                          {advancingId === order.id ? 'Updating...' : col.actionLabel}
                        </button>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </main>
    </div>
  );
}
