'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  Smartphone,
  CheckCircle2,
  XCircle,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { formatPaise } from '@/lib/types';

interface MockUpiCheckoutProps {
  orderId: string;
  orderToken: string;
  returnUrl: string;
  cafeName: string;
  primaryColor: string;
  tableLabel: string;
  amountPaise: number;
  initialStatus: string;
}

export default function MockUpiCheckout({
  orderId,
  orderToken,
  returnUrl,
  cafeName,
  primaryColor,
  tableLabel,
  amountPaise,
  initialStatus,
}: MockUpiCheckoutProps) {
  const router = useRouter();
  const [upiId, setUpiId] = useState('guest@okicici');
  const [phase, setPhase] = useState<'idle' | 'processing' | 'success' | 'failed'>(
    initialStatus !== 'pending_payment' ? 'success' : 'idle'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runSimulation = async (outcome: 'success' | 'failure') => {
    if (phase === 'processing') return;
    setPhase('processing');
    setErrorMsg(null);

    // 2s fake UPI processing state
    await new Promise((r) => setTimeout(r, 2000));

    const eventId = `mock_evt_${orderId}_${Date.now()}`;
    try {
      const res = await fetch('/api/mock-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_id: eventId,
          event: outcome === 'success' ? 'payment.captured' : 'payment.failed',
          order_id: orderId,
          amount_paise: amountPaise,
          upi_id: upiId,
          reason: outcome === 'failure' ? 'UPI collect declined in simulator' : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || outcome === 'failure') {
        setPhase('failed');
        setErrorMsg(
          data.error || 'Payment was declined by your UPI app. No money was deducted.'
        );
        return;
      }

      setPhase('success');
      setTimeout(() => {
        window.location.assign(returnUrl);
      }, 650);
    } catch {
      setPhase('failed');
      setErrorMsg('Network error reaching payment gateway. Please retry.');
    }
  };

  if (phase === 'success') {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-5">
        <div className="max-w-sm w-full rounded-3xl bg-white border border-[#E7DFD3] p-8 text-center shadow-sm space-y-4">
          <CheckCircle2 className="h-14 w-14 text-emerald-600 mx-auto" />
          <h1 className="text-xl font-bold text-[#231915]">Payment Confirmed</h1>
          <p className="text-sm text-[#6E5D53]">
            {formatPaise(amountPaise)} paid to {cafeName}. Taking you to your live order tracker...
          </p>
          <button
            type="button"
            onClick={() => window.location.assign(returnUrl)}
            className="w-full min-h-12 rounded-2xl text-white font-semibold text-sm"
            style={{ backgroundColor: primaryColor }}
          >
            View Live Order Status
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231915] flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-3xl bg-white border border-[#E7DFD3] shadow-lg overflow-hidden">
        {/* Top Merchant Banner */}
        <div
          className="px-6 py-5 text-white flex items-center justify-between"
          style={{ backgroundColor: primaryColor }}
        >
          <div>
            <p className="text-xs uppercase tracking-wider opacity-85">Paying</p>
            <h1 className="font-bold text-lg">{cafeName}</h1>
            <p className="text-xs opacity-85">Table {tableLabel}</p>
          </div>
          <div className="text-right">
            <p className="text-xs opacity-85">Amount</p>
            <p className="text-2xl font-bold tabular-nums">{formatPaise(amountPaise)}</p>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {phase === 'processing' ? (
            <div className="py-10 text-center space-y-4">
              <Loader2
                className="h-12 w-12 animate-spin mx-auto"
                style={{ color: primaryColor }}
              />
              <div>
                <p className="font-semibold text-base">Verifying UPI Payment...</p>
                <p className="text-xs text-[#6E5D53] mt-1">
                  Approve the {formatPaise(amountPaise)} request on {upiId || 'your UPI app'}
                </p>
              </div>
            </div>
          ) : phase === 'failed' ? (
            <div className="py-6 text-center space-y-4">
              <XCircle className="h-12 w-12 text-red-600 mx-auto" />
              <div>
                <p className="font-bold text-lg text-red-950">Payment Failed</p>
                <p className="text-sm text-red-700 mt-1">{errorMsg}</p>
              </div>
              <button
                type="button"
                onClick={() => setPhase('idle')}
                className="w-full min-h-12 rounded-2xl text-white font-semibold text-sm flex items-center justify-center gap-2"
                style={{ backgroundColor: primaryColor }}
              >
                <RotateCcw className="h-4 w-4" />
                Retry Payment
              </button>
            </div>
          ) : (
            <>
              {/* UPI App Quick Pills */}
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#8C7A6B]">
                  UPI Checkout (Mock Simulator)
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'GPay', suffix: '@okicici' },
                    { label: 'PhonePe', suffix: '@ybl' },
                    { label: 'Paytm', suffix: '@paytm' },
                  ].map((app) => (
                    <button
                      key={app.label}
                      type="button"
                      onClick={() => setUpiId(`guest${app.suffix}`)}
                      className={`min-h-11 rounded-xl border text-xs font-semibold transition ${
                        upiId.endsWith(app.suffix)
                          ? 'border-2 bg-[#FAF6F0]'
                          : 'border-[#E7DFD3] bg-white hover:bg-[#FAF6F0]'
                      }`}
                      style={
                        upiId.endsWith(app.suffix) ? { borderColor: primaryColor } : undefined
                      }
                    >
                      {app.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* UPI ID Field */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#5C4D44] flex items-center gap-1.5">
                  <Smartphone className="h-3.5 w-3.5" />
                  Enter UPI ID / VPA
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="yourname@okaxis"
                  className="w-full min-h-12 rounded-xl border border-[#D8CCBC] bg-[#FAF6F0] px-3.5 text-sm font-medium outline-none focus:border-[#8B3A1E]"
                />
              </div>

              {/* Primary Pay Button */}
              <button
                type="button"
                onClick={() => runSimulation('success')}
                disabled={!upiId.trim()}
                className="w-full min-h-13 rounded-2xl text-white font-semibold text-base shadow-md disabled:opacity-50 transition"
                style={{ backgroundColor: primaryColor }}
              >
                Pay {formatPaise(amountPaise)}
              </button>

              {/* Explicit Simulator Controls */}
              <div className="pt-2 border-t border-[#F0E9DF] space-y-2">
                <p className="text-[11px] text-center font-medium text-[#8C7A6B]">
                  Demo Simulator Controls (triggers POST /api/mock-webhook)
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => runSimulation('success')}
                    className="min-h-11 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-semibold hover:bg-emerald-100 transition"
                  >
                    Simulate success
                  </button>
                  <button
                    type="button"
                    onClick={() => runSimulation('failure')}
                    className="min-h-11 rounded-xl border border-red-300 bg-red-50 text-red-900 text-xs font-semibold hover:bg-red-100 transition"
                  >
                    Simulate failure
                  </button>
                </div>
              </div>
            </>
          )}

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#8C7A6B] pt-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>MockProvider active · Order #{orderId.slice(0, 6).toUpperCase()} · Token {orderToken.slice(0, 6)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
