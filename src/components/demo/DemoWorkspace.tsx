'use client';

import React, { useState } from 'react';
import {
  Smartphone,
  ChefHat,
  Store,
  Zap,
  ExternalLink,
  Coffee,
} from 'lucide-react';
import { formatPaise } from '@/lib/types';

interface DemoTable {
  id: string;
  label: string;
  signedUrl: string;
}

interface DemoWorkspaceProps {
  cafeName: string;
  tables: DemoTable[];
}

export default function DemoWorkspace({ cafeName, tables }: DemoWorkspaceProps) {
  const [selectedTableId, setSelectedTableId] = useState(tables[0]?.id ?? '');
  const [mobilePanel, setMobilePanel] = useState<'customer' | 'kitchen' | 'admin'>('customer');
  const [placingRandom, setPlacingRandom] = useState(false);
  const [lastRushMsg, setLastRushMsg] = useState<string | null>(null);

  const activeTable = tables.find((t) => t.id === selectedTableId) || tables[0];

  const placeRandomOrder = async () => {
    if (placingRandom) return;
    setPlacingRandom(true);
    setLastRushMsg(null);
    try {
      const res = await fetch('/api/demo/random-order', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setLastRushMsg(
          `Order #${String(data.orderId).slice(0, 6).toUpperCase()} (${data.tableLabel}) · ${formatPaise(data.totalPaise)} sent to Kitchen!`
        );
      } else {
        setLastRushMsg(data.error || 'Could not place random order');
      }
    } catch {
      setLastRushMsg('Network error placing random order');
    } finally {
      setPlacingRandom(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#18120F] text-[#FAF6F0] flex flex-col">
      {/* Top Control Bar */}
      <header className="border-b border-[#332924] bg-[#231B17] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-[#8B3A1E] flex items-center justify-center">
            <Coffee className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-sm sm:text-base">
              {cafeName} · Live Split-Screen Demo
            </h1>
            <p className="text-[11px] text-[#B5A699]">
              Order on the phone → Pay (Mock UPI) → Watch Kitchen chime → Advance status live
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {lastRushMsg && (
            <span className="rounded-full bg-emerald-950 border border-emerald-700 px-3 py-1 text-xs text-emerald-200">
              {lastRushMsg}
            </span>
          )}

          <div className="flex items-center gap-1.5 rounded-xl bg-[#2E241F] border border-[#3D312B] px-2.5 py-1">
            <span className="text-[11px] text-[#B5A699]">Table:</span>
            <select
              value={selectedTableId}
              onChange={(e) => setSelectedTableId(e.target.value)}
              className="bg-transparent text-xs font-bold text-white outline-none"
            >
              {tables.map((t) => (
                <option key={t.id} value={t.id} className="bg-[#231B17]">
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={placingRandom}
            onClick={placeRandomOrder}
            className="min-h-10 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#18120F] font-bold text-xs px-4 flex items-center gap-1.5 disabled:opacity-50 transition shadow-sm"
          >
            <Zap className="h-3.5 w-3.5" />
            {placingRandom ? 'Sending...' : 'Place random order'}
          </button>
        </div>
      </header>

      {/* Mobile Panel Switcher */}
      <div className="lg:hidden border-b border-[#332924] bg-[#231B17] px-3 py-2 grid grid-cols-3 gap-2">
        {[
          { id: 'customer', label: 'Customer', icon: Smartphone },
          { id: 'kitchen', label: 'Kitchen', icon: ChefHat },
          { id: 'admin', label: 'Admin', icon: Store },
        ].map((p) => {
          const Icon = p.icon;
          const active = mobilePanel === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setMobilePanel(p.id as typeof mobilePanel)}
              className={`min-h-10 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 ${
                active ? 'bg-[#8B3A1E] text-white' : 'bg-[#2E241F] text-[#C4B6A8]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {p.label}
            </button>
          );
        })}
      </div>

      {/* 3-Column Side-by-Side Iframes */}
      <main className="flex-1 p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-[780px]">
        {/* Customer Phone View (3 cols on desktop) */}
        <section
          className={`lg:col-span-3 flex flex-col rounded-2xl border border-[#332924] bg-[#231B17] overflow-hidden ${
            mobilePanel === 'customer' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="px-3.5 py-2.5 border-b border-[#332924] flex items-center justify-between">
            <span className="text-xs font-semibold flex items-center gap-1.5">
              <Smartphone className="h-3.5 w-3.5 text-amber-400" />
              Customer ({activeTable?.label})
            </span>
            {activeTable && (
              <a
                href={activeTable.signedUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-[#B5A699] hover:text-white flex items-center gap-1"
              >
                Open <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          <div className="flex-1 bg-[#140F0D] p-2 flex justify-center">
            {activeTable ? (
              <iframe
                key={activeTable.signedUrl}
                src={activeTable.signedUrl}
                title="Customer QR Ordering"
                className="w-full h-full min-h-[680px] rounded-2xl border-4 border-[#332924] bg-[#FAF6F0]"
              />
            ) : (
              <div className="p-6 text-xs text-[#B5A699]">No tables seeded yet.</div>
            )}
          </div>
        </section>

        {/* Kitchen Display System (5 cols on desktop) */}
        <section
          className={`lg:col-span-5 flex flex-col rounded-2xl border border-[#332924] bg-[#231B17] overflow-hidden ${
            mobilePanel === 'kitchen' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="px-3.5 py-2.5 border-b border-[#332924] flex items-center justify-between">
            <span className="text-xs font-semibold flex items-center gap-1.5">
              <ChefHat className="h-3.5 w-3.5 text-emerald-400" />
              Kitchen Display (/kitchen)
            </span>
            <a
              href="/kitchen"
              target="_blank"
              rel="noreferrer"
              className="text-[11px] text-[#B5A699] hover:text-white flex items-center gap-1"
            >
              Open <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <iframe
            src="/kitchen"
            title="Kitchen Display System"
            className="w-full flex-1 min-h-[680px] bg-[#1C1613]"
          />
        </section>

        {/* Manager Admin (4 cols on desktop) */}
        <section
          className={`lg:col-span-4 flex flex-col rounded-2xl border border-[#332924] bg-[#231B17] overflow-hidden ${
            mobilePanel === 'admin' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="px-3.5 py-2.5 border-b border-[#332924] flex items-center justify-between">
            <span className="text-xs font-semibold flex items-center gap-1.5">
              <Store className="h-3.5 w-3.5 text-sky-400" />
              Manager Admin (/admin)
            </span>
            <a
              href="/admin"
              target="_blank"
              rel="noreferrer"
              className="text-[11px] text-[#B5A699] hover:text-white flex items-center gap-1"
            >
              Open <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <iframe
            src="/admin"
            title="Manager Admin Dashboard"
            className="w-full flex-1 min-h-[680px] bg-[#FAF6F0]"
          />
        </section>
      </main>
    </div>
  );
}
