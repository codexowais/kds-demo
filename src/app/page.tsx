import Link from 'next/link';
import { connection } from 'next/server';
import { Coffee, QrCode, ChefHat, Store, MonitorPlay } from 'lucide-react';
import { createAdminClient } from '@/lib/supabase/server';
import { signTableQr } from '@/lib/qr';

export const instant = false;

export default async function HomePage() {
  await connection();
  let table1Url = '/order';
  try {
    const supabase = createAdminClient();
    const { data: tenant } = await supabase
      .from('tenants')
      .select('id')
      .eq('slug', 'roast-and-co')
      .maybeSingle();

    if (tenant) {
      const { data: t1 } = await supabase
        .from('tables')
        .select('id, qr_secret')
        .eq('tenant_id', tenant.id)
        .eq('label', 'T1')
        .maybeSingle();
      if (t1) {
        const sig = signTableQr(tenant.id, t1.id, t1.qr_secret);
        table1Url = `/order?table=${encodeURIComponent(t1.id)}&sig=${encodeURIComponent(sig)}`;
      }
    }
  } catch {
    // Env vars may not be configured yet during initial build
  }

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231915] flex items-center justify-center p-6">
      <div className="max-w-2xl w-full space-y-8">
        <div className="text-center space-y-3">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-[#8B3A1E] text-white flex items-center justify-center shadow-md">
            <Coffee className="h-7 w-7" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight">
            White-Label QR Table Ordering + KDS
          </h1>
          <p className="text-sm text-[#6E5D53] max-w-md mx-auto">
            Realtime cafe ordering powered by Next.js App Router, Supabase Postgres RLS &amp; Broadcast, and a swappable PaymentProvider.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Link
            href="/demo"
            className="sm:col-span-2 rounded-3xl bg-[#8B3A1E] text-white p-6 flex items-center justify-between hover:opacity-95 transition shadow-md"
          >
            <div className="space-y-1">
              <p className="text-xs uppercase tracking-wider opacity-80 font-semibold">
                Recommended
              </p>
              <h2 className="text-xl font-bold">Open Split-Screen Demo (/demo)</h2>
              <p className="text-xs opacity-90">
                Customer phone, Kitchen Display, and Manager Admin side by side + random rush button.
              </p>
            </div>
            <MonitorPlay className="h-8 w-8 shrink-0" />
          </Link>

          <Link
            href={table1Url}
            className="rounded-3xl bg-white border border-[#E7DFD3] p-5 hover:border-[#8B3A1E] transition space-y-2"
          >
            <QrCode className="h-6 w-6 text-[#8B3A1E]" />
            <h3 className="font-bold">Customer Menu (Table T1)</h3>
            <p className="text-xs text-[#6E5D53]">
              HMAC-signed QR table menu, modifiers, cart, and live order status.
            </p>
          </Link>

          <Link
            href="/kitchen"
            className="rounded-3xl bg-white border border-[#E7DFD3] p-5 hover:border-[#8B3A1E] transition space-y-2"
          >
            <ChefHat className="h-6 w-6 text-[#8B3A1E]" />
            <h3 className="font-bold">Kitchen Display (/kitchen)</h3>
            <p className="text-xs text-[#6E5D53]">
              3-column realtime KDS with audio chime, timers, and reconnect refetch.
            </p>
          </Link>

          <Link
            href="/admin"
            className="sm:col-span-2 rounded-3xl bg-white border border-[#E7DFD3] p-5 hover:border-[#8B3A1E] transition flex items-center justify-between"
          >
            <div className="space-y-1">
              <h3 className="font-bold">Manager Admin (/admin)</h3>
              <p className="text-xs text-[#6E5D53]">
                Live out-of-stock toggles, SQL sales views, printable QR sheet, and white-label brand settings.
              </p>
            </div>
            <Store className="h-6 w-6 text-[#8B3A1E] shrink-0" />
          </Link>
        </div>
      </div>
    </div>
  );
}
