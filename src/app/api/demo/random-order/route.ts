import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { GST_RATE } from '@/lib/types';

export async function POST() {
  const supabase = createAdminClient();

  const { data: tenant } = await supabase
    .from('tenants')
    .select('id')
    .eq('slug', 'roast-and-co')
    .maybeSingle();

  if (!tenant) {
    return NextResponse.json(
      { error: 'Demo cafe not seeded yet. Run `npm run seed` first.' },
      { status: 404 }
    );
  }

  const [{ data: tables }, { data: items }, { data: groups }, { data: mods }, { data: links }] =
    await Promise.all([
      supabase.from('tables').select('id, label').eq('tenant_id', tenant.id),
      supabase
        .from('items')
        .select('id, name, price_paise, is_available')
        .eq('tenant_id', tenant.id)
        .eq('is_available', true),
      supabase
        .from('modifier_groups')
        .select('id, min_select, max_select')
        .eq('tenant_id', tenant.id),
      supabase
        .from('modifiers')
        .select('id, group_id, name, price_delta_paise, is_available')
        .eq('tenant_id', tenant.id)
        .eq('is_available', true),
      supabase
        .from('item_modifier_groups')
        .select('item_id, group_id')
        .eq('tenant_id', tenant.id),
    ]);

  if (!tables?.length || !items?.length) {
    return NextResponse.json({ error: 'No available tables or items' }, { status: 400 });
  }

  const table = tables[Math.floor(Math.random() * tables.length)];
  const itemCount = 1 + Math.floor(Math.random() * 3);
  const chosenItems = Array.from({ length: itemCount }, () => {
    return items[Math.floor(Math.random() * items.length)];
  });

  const groupMap = new Map((groups || []).map((g) => [g.id, g]));
  let subtotalPaise = 0;

  const preparedLines = chosenItems.map((item) => {
    const qty = Math.random() < 0.25 ? 2 : 1;
    const itemGroupIds = (links || [])
      .filter((l) => l.item_id === item.id)
      .map((l) => l.group_id);

    const selectedMods: Array<{
      id: string;
      name: string;
      price_delta_paise: number;
    }> = [];

    for (const gId of itemGroupIds) {
      const grp = groupMap.get(gId);
      const grpMods = (mods || []).filter((m) => m.group_id === gId);
      if (!grp || grpMods.length === 0) continue;

      if (grp.min_select > 0) {
        const pick = grpMods[Math.floor(Math.random() * grpMods.length)];
        selectedMods.push(pick);
      } else if (Math.random() < 0.35) {
        const pick = grpMods[Math.floor(Math.random() * grpMods.length)];
        selectedMods.push(pick);
      }
    }

    const modDelta = selectedMods.reduce((s, m) => s + m.price_delta_paise, 0);
    const unitPricePaise = item.price_paise + modDelta;
    const lineTotalPaise = unitPricePaise * qty;
    subtotalPaise += lineTotalPaise;

    return {
      item,
      qty,
      unitPricePaise,
      lineTotalPaise,
      selectedMods,
    };
  });

  const taxPaise = Math.round(subtotalPaise * GST_RATE);
  const totalPaise = subtotalPaise + taxPaise;

  const sampleNotes = ['', '', '', 'Extra hot please', 'Less ice', 'Serve together'];
  const orderNote = sampleNotes[Math.floor(Math.random() * sampleNotes.length)];

  const { data: order, error: orderErr } = await supabase
    .from('orders')
    .insert({
      tenant_id: tenant.id,
      table_id: table.id,
      status: 'pending_payment',
      subtotal_paise: subtotalPaise,
      tax_paise: taxPaise,
      total_paise: totalPaise,
      notes: orderNote,
    })
    .select()
    .single();

  if (orderErr || !order) {
    return NextResponse.json({ error: 'Failed to create random order' }, { status: 500 });
  }

  for (const line of preparedLines) {
    const { data: oi } = await supabase
      .from('order_items')
      .insert({
        tenant_id: tenant.id,
        order_id: order.id,
        item_id: line.item.id,
        item_name: line.item.name,
        unit_price_paise: line.unitPricePaise,
        quantity: line.qty,
        line_total_paise: line.lineTotalPaise,
        notes: '',
      })
      .select()
      .single();

    if (oi && line.selectedMods.length > 0) {
      await supabase.from('order_item_modifiers').insert(
        line.selectedMods.map((m) => ({
          tenant_id: tenant.id,
          order_item_id: oi.id,
          modifier_id: m.id,
          modifier_name: m.name,
          price_delta_paise: m.price_delta_paise,
        }))
      );
    }
  }

  // Capture payment immediately so it lands live on /kitchen
  const eventId = `demo_rush_${crypto.randomBytes(6).toString('hex')}`;
  await supabase.rpc('capture_payment_and_advance_order', {
    p_event_id: eventId,
    p_provider: 'mock',
    p_event_type: 'payment.captured',
    p_order_id: order.id,
    p_provider_payment_id: `mock_pay_${crypto.randomBytes(5).toString('hex')}`,
    p_amount_paise: totalPaise,
    p_payload: { source: 'demo_random_order' },
  });

  return NextResponse.json({
    orderId: order.id,
    tableLabel: table.label,
    totalPaise,
  });
}
