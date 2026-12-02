#!/usr/bin/env node
import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Load .env.local or .env if present
for (const envFile of ['.env.local', '.env']) {
  const fullPath = path.resolve(process.cwd(), envFile);
  if (fs.existsSync(fullPath)) {
    const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function signTableQr(tenantId, tableId, secret) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${tenantId}:${tableId}`)
    .digest('base64url')
    .slice(0, 16);
}

async function ensureAuthUser(email, password, name) {
  const { data: listData, error: listErr } = await supabase.auth.admin.listUsers({ perPage: 200 });
  if (listErr) throw listErr;
  const existing = listData.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (existing) return existing;

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name },
  });
  if (error) throw error;
  return data.user;
}

async function main() {
  console.log('Seeding Roast & Co. demo cafe...');

  // 1. Upsert Tenant
  const { data: existingTenant } = await supabase
    .from('tenants')
    .select('*')
    .eq('slug', 'roast-and-co')
    .maybeSingle();

  let tenant = existingTenant;
  if (!tenant) {
    const { data, error } = await supabase
      .from('tenants')
      .insert({
        name: 'Roast & Co.',
        slug: 'roast-and-co',
        brand: {
          primaryColor: '#8B3A1E',
          accentColor: '#D97706',
          logoText: 'R',
          logoUrl: null,
          tagline: 'Single-origin brews & warm bakes',
        },
      })
      .select()
      .single();
    if (error) throw error;
    tenant = data;
  }
  console.log(`Tenant: ${tenant.name} (${tenant.id})`);

  // 2. Staff users
  const managerUser = await ensureAuthUser('manager@roastandco.demo', 'DemoCafe#2026', 'Aarav (Manager)');
  const baristaUser = await ensureAuthUser('barista@roastandco.demo', 'DemoCafe#2026', 'Meera (Barista)');

  await supabase.from('staff').upsert(
    [
      { user_id: managerUser.id, tenant_id: tenant.id, role: 'manager', name: 'Aarav (Manager)' },
      { user_id: baristaUser.id, tenant_id: tenant.id, role: 'barista', name: 'Meera (Barista)' },
    ],
    { onConflict: 'user_id,tenant_id' }
  );

  // 3. Tables (T1 - T6)
  const tableLabels = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'];
  for (const label of tableLabels) {
    const { data: existingTable } = await supabase
      .from('tables')
      .select('id')
      .eq('tenant_id', tenant.id)
      .eq('label', label)
      .maybeSingle();
    if (!existingTable) {
      const { error } = await supabase.from('tables').insert({
        tenant_id: tenant.id,
        label,
        qr_secret: crypto.randomBytes(24).toString('hex'),
      });
      if (error) throw error;
    }
  }

  const { data: tables } = await supabase
    .from('tables')
    .select('*')
    .eq('tenant_id', tenant.id)
    .order('label');

  // 4. Categories & Items (skip if already seeded)
  const { data: existingCats } = await supabase
    .from('categories')
    .select('id')
    .eq('tenant_id', tenant.id);

  if (!existingCats || existingCats.length === 0) {
    const { data: categories, error: catErr } = await supabase
      .from('categories')
      .insert([
        { tenant_id: tenant.id, name: 'Coffee', sort_order: 1 },
        { tenant_id: tenant.id, name: 'Cold Drinks', sort_order: 2 },
        { tenant_id: tenant.id, name: 'Bakery', sort_order: 3 },
      ])
      .select();
    if (catErr) throw catErr;

    const catMap = Object.fromEntries(categories.map((c) => [c.name, c.id]));

    const itemsPayload = [
      // Coffee (6)
      { category: 'Coffee', name: 'Espresso', description: 'Double shot of our Chikmagalur house roast', price_paise: 14000, sort_order: 1 },
      { category: 'Coffee', name: 'Cortado', description: 'Equal parts espresso and silky steamed milk', price_paise: 18000, sort_order: 2 },
      { category: 'Coffee', name: 'Cappuccino', description: 'Velvety microfoam over rich double espresso', price_paise: 20000, sort_order: 3 },
      { category: 'Coffee', name: 'Flat White', description: 'Micro-textured milk with a bold espresso finish', price_paise: 21000, sort_order: 4 },
      { category: 'Coffee', name: 'Spiced Jaggery Latte', description: 'House espresso sweetened with organic palm jaggery & cardamom', price_paise: 23000, sort_order: 5 },
      { category: 'Coffee', name: 'V60 Pour Over', description: 'Hand-brewed single estate filter coffee, floral & bright', price_paise: 24000, sort_order: 6 },

      // Cold Drinks (4)
      { category: 'Cold Drinks', name: 'Iced Americano', description: 'Double espresso poured over crystal ice & chilled water', price_paise: 17000, sort_order: 1 },
      { category: 'Cold Drinks', name: '18-Hour Cold Brew', description: 'Slow-steeped chocolatey cold brew over ice', price_paise: 22000, sort_order: 2 },
      { category: 'Cold Drinks', name: 'Iced Matcha Latte', description: 'Ceremonial Uji matcha whisked over chilled milk', price_paise: 26000, sort_order: 3 },
      { category: 'Cold Drinks', name: 'Hibiscus & Kokum Cooler', description: 'Sparkling botanical refresher with a tangy coastal twist', price_paise: 19000, sort_order: 4 },

      // Bakery (4)
      { category: 'Bakery', name: 'Cultured Butter Croissant', description: 'Flaky 27-layer French pastry baked fresh each morning', price_paise: 16000, sort_order: 1 },
      { category: 'Bakery', name: 'Pain au Chocolat', description: '70% dark chocolate batons wrapped in laminated dough', price_paise: 19000, sort_order: 2 },
      { category: 'Bakery', name: 'Swedish Cardamom Bun', description: 'Twisted brioche knot glazed with crushed green cardamom', price_paise: 15000, sort_order: 3 },
      { category: 'Bakery', name: 'Burnt Basque Cheesecake', description: 'Caramelized crust with a custardy vanilla bean center', price_paise: 28000, sort_order: 4 },
    ];

    const { data: insertedItems, error: itemErr } = await supabase
      .from('items')
      .insert(
        itemsPayload.map((it) => ({
          tenant_id: tenant.id,
          category_id: catMap[it.category],
          name: it.name,
          description: it.description,
          price_paise: it.price_paise,
          is_available: true,
          sort_order: it.sort_order,
        }))
      )
      .select();
    if (itemErr) throw itemErr;

    // 5. Modifier Groups & Modifiers
    const { data: modGroups, error: mgErr } = await supabase
      .from('modifier_groups')
      .insert([
        { tenant_id: tenant.id, name: 'Size', min_select: 1, max_select: 1, sort_order: 1 },
        { tenant_id: tenant.id, name: 'Milk Type', min_select: 1, max_select: 1, sort_order: 2 },
        { tenant_id: tenant.id, name: 'Extra Shot', min_select: 0, max_select: 2, sort_order: 3 },
        { tenant_id: tenant.id, name: 'Sugar Level', min_select: 1, max_select: 1, sort_order: 4 },
      ])
      .select();
    if (mgErr) throw mgErr;

    const mgMap = Object.fromEntries(modGroups.map((g) => [g.name, g.id]));

    const { error: modErr } = await supabase.from('modifiers').insert([
      // Size
      { tenant_id: tenant.id, group_id: mgMap['Size'], name: 'Regular', price_delta_paise: 0, sort_order: 1 },
      { tenant_id: tenant.id, group_id: mgMap['Size'], name: 'Large', price_delta_paise: 4000, sort_order: 2 },
      // Milk Type
      { tenant_id: tenant.id, group_id: mgMap['Milk Type'], name: 'Whole Milk', price_delta_paise: 0, sort_order: 1 },
      { tenant_id: tenant.id, group_id: mgMap['Milk Type'], name: 'Oat Milk', price_delta_paise: 5000, sort_order: 2 },
      { tenant_id: tenant.id, group_id: mgMap['Milk Type'], name: 'Almond Milk', price_delta_paise: 5000, sort_order: 3 },
      { tenant_id: tenant.id, group_id: mgMap['Milk Type'], name: 'Soy Milk', price_delta_paise: 3000, sort_order: 4 },
      // Extra Shot
      { tenant_id: tenant.id, group_id: mgMap['Extra Shot'], name: 'Extra Espresso Shot', price_delta_paise: 6000, sort_order: 1 },
      { tenant_id: tenant.id, group_id: mgMap['Extra Shot'], name: 'Decaf Shot', price_delta_paise: 6000, sort_order: 2 },
      // Sugar Level
      { tenant_id: tenant.id, group_id: mgMap['Sugar Level'], name: 'Normal Sugar', price_delta_paise: 0, sort_order: 1 },
      { tenant_id: tenant.id, group_id: mgMap['Sugar Level'], name: 'Less Sugar', price_delta_paise: 0, sort_order: 2 },
      { tenant_id: tenant.id, group_id: mgMap['Sugar Level'], name: 'No Sugar', price_delta_paise: 0, sort_order: 3 },
    ]);
    if (modErr) throw modErr;

    // Link modifier groups to Coffee & Cold Drinks items
    const itemGroupLinks = [];
    for (const item of insertedItems) {
      if (item.category_id === catMap['Coffee'] || item.category_id === catMap['Cold Drinks']) {
        itemGroupLinks.push(
          { tenant_id: tenant.id, item_id: item.id, group_id: mgMap['Size'], sort_order: 1 },
          { tenant_id: tenant.id, item_id: item.id, group_id: mgMap['Sugar Level'], sort_order: 4 }
        );
        const noMilkItems = ['Espresso', 'V60 Pour Over', 'Iced Americano', 'Hibiscus & Kokum Cooler'];
        if (!noMilkItems.includes(item.name)) {
          itemGroupLinks.push({ tenant_id: tenant.id, item_id: item.id, group_id: mgMap['Milk Type'], sort_order: 2 });
        }
        if (item.name !== 'Hibiscus & Kokum Cooler' && item.name !== 'Iced Matcha Latte') {
          itemGroupLinks.push({ tenant_id: tenant.id, item_id: item.id, group_id: mgMap['Extra Shot'], sort_order: 3 });
        }
      }
    }

    const { error: linkErr } = await supabase.from('item_modifier_groups').insert(itemGroupLinks);
    if (linkErr) throw linkErr;
  }

  console.log('\n--- Demo Credentials ---');
  console.log('Manager: manager@roastandco.demo / DemoCafe#2026');
  console.log('Barista: barista@roastandco.demo / DemoCafe#2026');
  console.log('\n--- Signed Table QR URLs ---');
  for (const t of tables || []) {
    const sig = signTableQr(tenant.id, t.id, t.qr_secret);
    console.log(`${t.label}: ${APP_URL}/order?table=${t.id}&sig=${sig}`);
  }
  console.log('\nSeed complete!');
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
