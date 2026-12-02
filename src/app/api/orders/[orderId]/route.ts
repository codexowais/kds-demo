import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';

export async function GET(
  req: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  const { orderId } = await context.params;
  const { searchParams } = new URL(req.url);
  const token = searchParams.get('token');

  if (!token) {
    return NextResponse.json({ error: 'Missing order token' }, { status: 401 });
  }

  const supabase = createAdminClient();

  const { data: order, error } = await supabase
    .from('orders')
    .select(
      `
      id,
      tenant_id,
      table_id,
      status,
      subtotal_paise,
      tax_paise,
      total_paise,
      notes,
      order_token,
      created_at,
      paid_at,
      updated_at,
      tables ( label ),
      tenants ( id, name, slug, brand ),
      order_items (
        id,
        item_name,
        unit_price_paise,
        quantity,
        line_total_paise,
        notes,
        order_item_modifiers (
          id,
          modifier_name,
          price_delta_paise
        )
      )
    `
    )
    .eq('id', orderId)
    .maybeSingle();

  if (error || !order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }

  if (order.order_token !== token) {
    return NextResponse.json({ error: 'Invalid order token' }, { status: 403 });
  }

  // Strip order_token from response payload if not needed, or keep minimal safe fields
  return NextResponse.json({
    id: order.id,
    tenant_id: order.tenant_id,
    table_id: order.table_id,
    status: order.status,
    subtotal_paise: order.subtotal_paise,
    tax_paise: order.tax_paise,
    total_paise: order.total_paise,
    notes: order.notes,
    created_at: order.created_at,
    paid_at: order.paid_at,
    updated_at: order.updated_at,
    table_label: (order.tables as unknown as { label: string } | null)?.label ?? 'Table',
    tenant: order.tenants,
    items: order.order_items,
  });
}
