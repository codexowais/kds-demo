import { createServerSupabaseClient } from '@/lib/supabase/server';
import StaffLoginForm from '@/components/auth/StaffLoginForm';
import KitchenBoard, { type KitchenOrder } from '@/components/kitchen/KitchenBoard';
import type { OrderStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function KitchenPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <StaffLoginForm
        title="Kitchen Display Login"
        subtitle="Sign in with your barista or manager account"
        defaultRole="barista"
      />
    );
  }

  const { data: staffRow } = await supabase
    .from('staff')
    .select('tenant_id, role, name, tenants ( id, name )')
    .eq('user_id', user.id)
    .maybeSingle();

  if (!staffRow) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <div className="max-w-sm w-full rounded-3xl bg-white border border-[#E7DFD3] p-7 text-center space-y-2">
          <h1 className="font-bold text-lg">No Cafe Assigned</h1>
          <p className="text-sm text-[#6E5D53]">
            Your account ({user.email}) is not linked to any cafe staff record.
          </p>
        </div>
      </div>
    );
  }

  const tenant = staffRow.tenants as unknown as { id: string; name: string };

  const { data: activeOrders } = await supabase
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
    .eq('tenant_id', tenant.id)
    .in('status', ['new', 'preparing', 'ready'])
    .order('created_at', { ascending: true });

  const initialOrders: KitchenOrder[] = (activeOrders || []).map((o) => ({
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

  return (
    <KitchenBoard
      tenantId={tenant.id}
      tenantName={tenant.name}
      staffName={staffRow.name}
      staffEmail={user.email || 'staff'}
      initialOrders={initialOrders}
    />
  );
}
