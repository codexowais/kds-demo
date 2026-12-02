import { createServerSupabaseClient } from '@/lib/supabase/server';
import { signTableQr } from '@/lib/qr';
import StaffLoginForm from '@/components/auth/StaffLoginForm';
import AdminDashboard from '@/components/admin/AdminDashboard';
import type { BrandConfig } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <StaffLoginForm
        title="Manager Admin Login"
        subtitle="Sign in with your cafe manager account"
        defaultRole="manager"
      />
    );
  }

  const { data: staffRow } = await supabase
    .from('staff')
    .select('tenant_id, role, name, tenants ( id, name, brand )')
    .eq('user_id', user.id)
    .maybeSingle();

  if (!staffRow || staffRow.role !== 'manager') {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <div className="max-w-sm w-full rounded-3xl bg-white border border-[#E7DFD3] p-7 text-center space-y-2">
          <h1 className="font-bold text-lg">Manager Access Required</h1>
          <p className="text-sm text-[#6E5D53]">
            Signed in as {user.email}. Only manager accounts can access `/admin`.
          </p>
        </div>
      </div>
    );
  }

  const tenant = staffRow.tenants as unknown as {
    id: string;
    name: string;
    brand: BrandConfig;
  };

  const todayIst = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
  }).format(new Date());

  const [
    { data: itemRows },
    { data: tableRows },
    { data: sumRow },
    { data: topRows },
    { data: hrRows },
  ] = await Promise.all([
    supabase
      .from('items')
      .select('id, name, price_paise, is_available, categories ( name )')
      .eq('tenant_id', tenant.id)
      .order('sort_order'),
    supabase
      .from('tables')
      .select('id, label, qr_secret')
      .eq('tenant_id', tenant.id)
      .order('label'),
    supabase
      .from('v_daily_sales_summary')
      .select('order_count, revenue_paise, avg_order_value_paise')
      .eq('tenant_id', tenant.id)
      .eq('order_date', todayIst)
      .maybeSingle(),
    supabase
      .from('v_top_items_today')
      .select('item_name, quantity_sold, revenue_paise')
      .eq('tenant_id', tenant.id)
      .order('quantity_sold', { ascending: false })
      .limit(6),
    supabase
      .from('v_hourly_revenue_today')
      .select('hour_of_day, order_count, revenue_paise')
      .eq('tenant_id', tenant.id)
      .order('hour_of_day'),
  ]);

  const items = (itemRows || []).map((it) => ({
    id: it.id,
    name: it.name,
    price_paise: it.price_paise,
    is_available: it.is_available,
    category_name: (it.categories as unknown as { name: string } | null)?.name ?? 'Menu',
  }));

  const tables = (tableRows || []).map((t) => {
    const sig = signTableQr(tenant.id, t.id, t.qr_secret);
    return {
      id: t.id,
      label: t.label,
      signedUrl: `/order?table=${encodeURIComponent(t.id)}&sig=${encodeURIComponent(sig)}`,
    };
  });

  return (
    <AdminDashboard
      tenantId={tenant.id}
      initialTenantName={tenant.name}
      initialBrand={tenant.brand}
      staffName={staffRow.name}
      initialItems={items}
      tables={tables}
      initialSales={
        sumRow || { order_count: 0, revenue_paise: 0, avg_order_value_paise: 0 }
      }
      initialTopItems={topRows || []}
      initialHourly={hrRows || []}
    />
  );
}
