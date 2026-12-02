import Link from 'next/link';
import { createAdminClient } from '@/lib/supabase/server';
import MockUpiCheckout from '@/components/pay/MockUpiCheckout';

export const dynamic = 'force-dynamic';

export default async function PayOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ token?: string; returnUrl?: string }>;
}) {
  const { orderId } = await params;
  const { token, returnUrl } = await searchParams;

  if (!token) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <div className="max-w-sm w-full rounded-3xl bg-white border border-[#E7DFD3] p-8 text-center space-y-3">
          <h1 className="text-lg font-bold">Invalid Payment Link</h1>
          <p className="text-sm text-[#6E5D53]">Missing order token.</p>
          <Link href="/demo" className="inline-block text-sm font-semibold text-[#8B3A1E] underline">
            Go to Demo
          </Link>
        </div>
      </div>
    );
  }

  const supabase = createAdminClient();
  const { data: order } = await supabase
    .from('orders')
    .select(
      `
      id, tenant_id, table_id, status, total_paise, order_token,
      tables ( label, qr_secret ),
      tenants ( name, brand )
    `
    )
    .eq('id', orderId)
    .maybeSingle();

  if (!order || order.order_token !== token) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <div className="max-w-sm w-full rounded-3xl bg-white border border-[#E7DFD3] p-8 text-center space-y-3">
          <h1 className="text-lg font-bold">Order Not Found</h1>
          <p className="text-sm text-[#6E5D53]">
            This payment session is invalid or has expired.
          </p>
        </div>
      </div>
    );
  }

  const tenant = order.tenants as unknown as {
    name: string;
    brand?: { primaryColor?: string };
  } | null;
  const table = order.tables as unknown as { label: string } | null;

  const fallbackReturn = `/order?table=${encodeURIComponent(order.table_id)}&order=${encodeURIComponent(order.id)}&token=${encodeURIComponent(token)}`;

  return (
    <MockUpiCheckout
      orderId={order.id}
      orderToken={token}
      returnUrl={returnUrl || fallbackReturn}
      cafeName={tenant?.name || 'Cafe'}
      primaryColor={tenant?.brand?.primaryColor || '#8B3A1E'}
      tableLabel={table?.label || 'Table'}
      amountPaise={order.total_paise}
      initialStatus={order.status}
    />
  );
}
