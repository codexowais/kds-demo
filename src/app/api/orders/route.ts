import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { verifyTableQr } from '@/lib/qr';
import { GST_RATE } from '@/lib/types';
import { getPaymentProvider } from '@/lib/payments';

interface OrderLineInput {
  itemId: string;
  quantity: number;
  modifierIds?: string[];
  notes?: string;
}

export async function POST(req: Request) {
  let body: {
    tableId?: string;
    sig?: string;
    items?: OrderLineInput[];
    notes?: string;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { tableId, sig, items: requestedLines, notes } = body;

  if (!tableId || !sig) {
    return NextResponse.json({ error: 'Missing tableId or sig' }, { status: 400 });
  }

  if (!Array.isArray(requestedLines) || requestedLines.length === 0) {
    return NextResponse.json({ error: 'Cart cannot be empty' }, { status: 400 });
  }

  const supabase = createAdminClient();

  // 1. Verify table + QR signature
  const { data: table, error: tableErr } = await supabase
    .from('tables')
    .select('id, tenant_id, label, qr_secret')
    .eq('id', tableId)
    .maybeSingle();

  if (tableErr || !table) {
    return NextResponse.json({ error: 'Invalid table' }, { status: 404 });
  }

  if (!verifyTableQr(table.tenant_id, table.id, table.qr_secret, sig)) {
    return NextResponse.json({ error: 'Invalid QR signature. Please scan the table QR again.' }, { status: 403 });
  }

  // 2. Fetch tenant items, modifier groups, modifiers, and item_modifier_groups
  const itemIds = [...new Set(requestedLines.map((l) => l.itemId))];
  const { data: dbItems, error: itemsErr } = await supabase
    .from('items')
    .select('id, name, price_paise, is_available')
    .eq('tenant_id', table.tenant_id)
    .in('id', itemIds);

  if (itemsErr) {
    return NextResponse.json({ error: 'Failed to load menu items' }, { status: 500 });
  }

  const itemMap = new Map((dbItems || []).map((it) => [it.id, it]));

  const { data: itemModLinks } = await supabase
    .from('item_modifier_groups')
    .select('item_id, group_id')
    .eq('tenant_id', table.tenant_id)
    .in('item_id', itemIds);

  const groupIds = [...new Set((itemModLinks || []).map((l) => l.group_id))];

  const { data: dbGroups } = groupIds.length
    ? await supabase
        .from('modifier_groups')
        .select('id, name, min_select, max_select')
        .eq('tenant_id', table.tenant_id)
        .in('id', groupIds)
    : { data: [] };

  const { data: dbModifiers } = groupIds.length
    ? await supabase
        .from('modifiers')
        .select('id, group_id, name, price_delta_paise, is_available')
        .eq('tenant_id', table.tenant_id)
        .in('group_id', groupIds)
    : { data: [] };

  const groupMap = new Map((dbGroups || []).map((g) => [g.id, g]));
  const modMap = new Map((dbModifiers || []).map((m) => [m.id, m]));
  const itemGroupsMap = new Map<string, string[]>();
  for (const link of itemModLinks || []) {
    const arr = itemGroupsMap.get(link.item_id) || [];
    arr.push(link.group_id);
    itemGroupsMap.set(link.item_id, arr);
  }

  // 3. Recompute prices server-side & validate availability + modifier rules
  let subtotalPaise = 0;
  const preparedLines: Array<{
    itemId: string;
    itemName: string;
    unitPricePaise: number;
    quantity: number;
    lineTotalPaise: number;
    notes: string;
    modifiers: Array<{
      modifierId: string;
      modifierName: string;
      priceDeltaPaise: number;
    }>;
  }> = [];

  for (const line of requestedLines) {
    const qty = Number(line.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
      return NextResponse.json({ error: 'Invalid item quantity' }, { status: 400 });
    }

    const dbItem = itemMap.get(line.itemId);
    if (!dbItem) {
      return NextResponse.json({ error: 'Menu item not found' }, { status: 400 });
    }
    if (!dbItem.is_available) {
      return NextResponse.json(
        { error: `"${dbItem.name}" just went out of stock. Please remove it from your cart.` },
        { status: 409 }
      );
    }

    const allowedGroupIds = new Set(itemGroupsMap.get(dbItem.id) || []);
    const selectedModIds = [...new Set(Array.isArray(line.modifierIds) ? line.modifierIds : [])];
    const countsByGroup = new Map<string, number>();
    const resolvedMods: Array<{
      modifierId: string;
      modifierName: string;
      priceDeltaPaise: number;
    }> = [];

    let modDeltaSum = 0;
    for (const modId of selectedModIds) {
      const mod = modMap.get(modId);
      if (!mod || !allowedGroupIds.has(mod.group_id)) {
        return NextResponse.json(
          { error: `Invalid modifier for ${dbItem.name}` },
          { status: 400 }
        );
      }
      if (!mod.is_available) {
        return NextResponse.json(
          { error: `Option "${mod.name}" is currently unavailable` },
          { status: 409 }
        );
      }
      countsByGroup.set(mod.group_id, (countsByGroup.get(mod.group_id) || 0) + 1);
      modDeltaSum += mod.price_delta_paise;
      resolvedMods.push({
        modifierId: mod.id,
        modifierName: mod.name,
        priceDeltaPaise: mod.price_delta_paise,
      });
    }

    for (const gId of allowedGroupIds) {
      const group = groupMap.get(gId);
      if (!group) continue;
      const count = countsByGroup.get(gId) || 0;
      if (count < group.min_select || count > group.max_select) {
        return NextResponse.json(
          {
            error: `Please select ${group.min_select === group.max_select ? group.min_select : `${group.min_select}-${group.max_select}`} option(s) for ${group.name} on ${dbItem.name}`,
          },
          { status: 400 }
        );
      }
    }

    const unitPricePaise = dbItem.price_paise + modDeltaSum;
    const lineTotalPaise = unitPricePaise * qty;
    subtotalPaise += lineTotalPaise;

    preparedLines.push({
      itemId: dbItem.id,
      itemName: dbItem.name,
      unitPricePaise,
      quantity: qty,
      lineTotalPaise,
      notes: (line.notes || '').slice(0, 200),
      modifiers: resolvedMods,
    });
  }

  const taxPaise = Math.round(subtotalPaise * GST_RATE);
  const totalPaise = subtotalPaise + taxPaise;

  // 4. Insert order + snapshot items + modifiers + initial order event
  const { data: order, error: orderErr } = await supabase
    .from('orders')
    .insert({
      tenant_id: table.tenant_id,
      table_id: table.id,
      status: 'pending_payment',
      subtotal_paise: subtotalPaise,
      tax_paise: taxPaise,
      total_paise: totalPaise,
      notes: (notes || '').slice(0, 300),
    })
    .select()
    .single();

  if (orderErr || !order) {
    return NextResponse.json({ error: 'Could not create order' }, { status: 500 });
  }

  for (const line of preparedLines) {
    const { data: orderItem, error: oiErr } = await supabase
      .from('order_items')
      .insert({
        tenant_id: table.tenant_id,
        order_id: order.id,
        item_id: line.itemId,
        item_name: line.itemName,
        unit_price_paise: line.unitPricePaise,
        quantity: line.quantity,
        line_total_paise: line.lineTotalPaise,
        notes: line.notes,
      })
      .select()
      .single();

    if (oiErr || !orderItem) {
      return NextResponse.json({ error: 'Could not save order items' }, { status: 500 });
    }

    if (line.modifiers.length > 0) {
      const { error: oimErr } = await supabase.from('order_item_modifiers').insert(
        line.modifiers.map((m) => ({
          tenant_id: table.tenant_id,
          order_item_id: orderItem.id,
          modifier_id: m.modifierId,
          modifier_name: m.modifierName,
          price_delta_paise: m.priceDeltaPaise,
        }))
      );
      if (oimErr) {
        return NextResponse.json({ error: 'Could not save order modifiers' }, { status: 500 });
      }
    }
  }

  await supabase.from('order_events').insert({
    tenant_id: table.tenant_id,
    order_id: order.id,
    from_status: null,
    to_status: 'pending_payment',
    actor_type: 'customer',
    actor_id: table.label,
  });

  // 5. Create payment intent via configured PaymentProvider (MockProvider by default)
  const paymentProvider = getPaymentProvider();
  await paymentProvider.createPayment({
    id: order.id,
    tenant_id: order.tenant_id,
    total_paise: order.total_paise,
    order_token: order.order_token,
  });

  return NextResponse.json({
    orderId: order.id,
    orderToken: order.order_token,
    totalPaise: order.total_paise,
  });
}
