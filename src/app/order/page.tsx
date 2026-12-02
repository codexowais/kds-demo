import Link from 'next/link';
import { QrCode } from 'lucide-react';
import { createAdminClient } from '@/lib/supabase/server';
import { verifyTableQr } from '@/lib/qr';
import OrderApp from '@/components/order/OrderApp';
import type { Category, MenuItem, ModifierGroup, TenantInfo } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function OrderPage({
  searchParams,
}: {
  searchParams: Promise<{ table?: string; sig?: string; order?: string; token?: string }>;
}) {
  const params = await searchParams;
  const tableId = params.table;
  const sig = params.sig;

  if (!tableId || !sig) {
    return <InvalidQrScreen />;
  }

  const supabase = createAdminClient();

  const { data: table } = await supabase
    .from('tables')
    .select('id, tenant_id, label, qr_secret')
    .eq('id', tableId)
    .maybeSingle();

  if (!table || !verifyTableQr(table.tenant_id, table.id, table.qr_secret, sig)) {
    return <InvalidQrScreen />;
  }

  const { data: tenantRow } = await supabase
    .from('tenants')
    .select('id, name, slug, brand')
    .eq('id', table.tenant_id)
    .single();

  if (!tenantRow) {
    return <InvalidQrScreen />;
  }

  const tenant: TenantInfo = {
    id: tenantRow.id,
    name: tenantRow.name,
    slug: tenantRow.slug,
    brand: tenantRow.brand,
  };

  const [{ data: catRows }, { data: itemRows }, { data: groupRows }, { data: modRows }, { data: linkRows }] =
    await Promise.all([
      supabase
        .from('categories')
        .select('id, name, sort_order')
        .eq('tenant_id', tenant.id)
        .order('sort_order'),
      supabase
        .from('items')
        .select('id, category_id, name, description, price_paise, is_available, sort_order')
        .eq('tenant_id', tenant.id)
        .order('sort_order'),
      supabase
        .from('modifier_groups')
        .select('id, name, min_select, max_select, sort_order')
        .eq('tenant_id', tenant.id)
        .order('sort_order'),
      supabase
        .from('modifiers')
        .select('id, group_id, name, price_delta_paise, is_available, sort_order')
        .eq('tenant_id', tenant.id)
        .order('sort_order'),
      supabase
        .from('item_modifier_groups')
        .select('item_id, group_id, sort_order')
        .eq('tenant_id', tenant.id)
        .order('sort_order'),
    ]);

  const itemGroupsMap = new Map<string, string[]>();
  for (const link of linkRows || []) {
    const arr = itemGroupsMap.get(link.item_id) || [];
    arr.push(link.group_id);
    itemGroupsMap.set(link.item_id, arr);
  }

  const items: MenuItem[] = (itemRows || []).map((it) => ({
    ...it,
    modifier_group_ids: itemGroupsMap.get(it.id) || [],
  }));

  const modifierGroups: ModifierGroup[] = (groupRows || []).map((g) => ({
    ...g,
    modifiers: (modRows || []).filter((m) => m.group_id === g.id),
  }));

  // Optional: if returning from /pay/[orderId], load the tracked order
  let trackedOrder = null;
  if (params.order && params.token) {
    const { data: orderRow } = await supabase
      .from('orders')
      .select(
        `
        id, status, subtotal_paise, tax_paise, total_paise, notes, order_token, created_at, paid_at,
        order_items (
          id, item_name, unit_price_paise, quantity, line_total_paise, notes,
          order_item_modifiers ( id, modifier_name, price_delta_paise )
        )
      `
      )
      .eq('id', params.order)
      .eq('tenant_id', tenant.id)
      .maybeSingle();

    if (orderRow && orderRow.order_token === params.token) {
      trackedOrder = {
        id: orderRow.id,
        status: orderRow.status,
        subtotal_paise: orderRow.subtotal_paise,
        tax_paise: orderRow.tax_paise,
        total_paise: orderRow.total_paise,
        notes: orderRow.notes,
        created_at: orderRow.created_at,
        paid_at: orderRow.paid_at,
        table_label: table.label,
        items: orderRow.order_items || [],
      };
    }
  }

  return (
    <OrderApp
      initialTenant={tenant}
      tableId={table.id}
      tableLabel={table.label}
      sig={sig}
      categories={(catRows || []) as Category[]}
      initialItems={items}
      modifierGroups={modifierGroups}
      initialTrackedOrder={trackedOrder}
      initialOrderToken={params.token ?? null}
    />
  );
}

function InvalidQrScreen() {
  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231915] flex items-center justify-center p-6">
      <div className="max-w-sm w-full rounded-3xl bg-white border border-[#E7DFD3] p-8 text-center shadow-sm space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F3ECE2] text-[#8B3A1E]">
          <QrCode className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-bold">Scan the QR on your table again</h1>
        <p className="text-sm text-[#6E5D53]">
          This table link looks expired or incomplete. Point your camera at the QR tent on your table to open the menu.
        </p>
        <Link
          href="/demo"
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#8B3A1E] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 transition"
        >
          Open Interactive Demo
        </Link>
      </div>
    </div>
  );
}
