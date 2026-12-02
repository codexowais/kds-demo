-- 001_initial_schema.sql
-- White-label QR Table Ordering + Kitchen Display System (KDS)
-- All money values are stored as integer paise (1 INR = 100 paise).

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. TABLES
-- ============================================================================

CREATE TABLE public.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  brand jsonb NOT NULL DEFAULT '{
    "primaryColor": "#9A3412",
    "accentColor": "#D97706",
    "logoText": "K",
    "logoUrl": null,
    "tagline": "Crafted fresh to your table"
  }'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('manager', 'barista')),
  name text NOT NULL DEFAULT 'Staff',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, tenant_id)
);

CREATE TABLE public.tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  label text NOT NULL,
  qr_secret text NOT NULL DEFAULT encode(gen_random_bytes(24), 'hex'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, label)
);

CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_paise integer NOT NULL CHECK (price_paise >= 0),
  is_available boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.modifier_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  min_select integer NOT NULL DEFAULT 0 CHECK (min_select >= 0),
  max_select integer NOT NULL DEFAULT 1 CHECK (max_select >= 1),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.modifiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.modifier_groups(id) ON DELETE CASCADE,
  name text NOT NULL,
  price_delta_paise integer NOT NULL DEFAULT 0,
  is_available boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.item_modifier_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.modifier_groups(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  UNIQUE (item_id, group_id)
);

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  table_id uuid NOT NULL REFERENCES public.tables(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('pending_payment', 'new', 'preparing', 'ready', 'served', 'cancelled')),
  subtotal_paise integer NOT NULL CHECK (subtotal_paise >= 0),
  tax_paise integer NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  total_paise integer NOT NULL CHECK (total_paise >= 0),
  notes text NOT NULL DEFAULT '',
  order_token text NOT NULL DEFAULT encode(gen_random_bytes(24), 'hex'),
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  item_id uuid REFERENCES public.items(id) ON DELETE SET NULL,
  item_name text NOT NULL,
  unit_price_paise integer NOT NULL CHECK (unit_price_paise >= 0),
  quantity integer NOT NULL CHECK (quantity > 0),
  line_total_paise integer NOT NULL CHECK (line_total_paise >= 0),
  notes text NOT NULL DEFAULT ''
);

CREATE TABLE public.order_item_modifiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  order_item_id uuid NOT NULL REFERENCES public.order_items(id) ON DELETE CASCADE,
  modifier_id uuid REFERENCES public.modifiers(id) ON DELETE SET NULL,
  modifier_name text NOT NULL,
  price_delta_paise integer NOT NULL DEFAULT 0
);

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'mock',
  provider_order_id text,
  provider_payment_id text,
  amount_paise integer NOT NULL CHECK (amount_paise >= 0),
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'captured', 'failed')),
  raw_response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.webhook_events (
  event_id text PRIMARY KEY,
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  provider text NOT NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  actor_type text NOT NULL DEFAULT 'system',
  actor_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 2. INDEXES
-- ============================================================================

CREATE INDEX idx_staff_user_tenant ON public.staff(user_id, tenant_id);
CREATE INDEX idx_tables_tenant ON public.tables(tenant_id);
CREATE INDEX idx_categories_tenant_sort ON public.categories(tenant_id, sort_order);
CREATE INDEX idx_items_tenant_cat ON public.items(tenant_id, category_id, sort_order);
CREATE INDEX idx_orders_tenant_status_created ON public.orders(tenant_id, status, created_at DESC);
CREATE INDEX idx_orders_token ON public.orders(order_token);
CREATE INDEX idx_order_items_order ON public.order_items(order_id);
CREATE INDEX idx_order_item_mods_item ON public.order_item_modifiers(order_item_id);
CREATE INDEX idx_payments_order ON public.payments(order_id);
CREATE INDEX idx_order_events_order ON public.order_events(order_id, created_at);

-- ============================================================================
-- 3. HELPER FUNCTIONS & STATUS MACHINE
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_tenant_staff(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.staff s
    WHERE s.user_id = auth.uid()
      AND s.tenant_id = p_tenant_id
  );
$$;

CREATE OR REPLACE FUNCTION public.is_tenant_manager(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.staff s
    WHERE s.user_id = auth.uid()
      AND s.tenant_id = p_tenant_id
      AND s.role = 'manager'
  );
$$;

-- Enforced order status machine:
-- pending_payment -> new -> preparing -> ready -> served
-- plus cancelled (from pending_payment, new, preparing, ready)
CREATE OR REPLACE FUNCTION public.transition_order_status(
  p_order_id uuid,
  p_to_status text,
  p_actor_type text DEFAULT 'system',
  p_actor_id text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_from_status text;
  v_allowed boolean := false;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found', p_order_id;
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_tenant_staff(v_order.tenant_id) THEN
    RAISE EXCEPTION 'Unauthorized: not staff of tenant %', v_order.tenant_id;
  END IF;

  v_from_status := v_order.status;

  IF v_from_status = p_to_status THEN
    RETURN v_order;
  END IF;

  v_allowed := CASE
    WHEN v_from_status = 'pending_payment' AND p_to_status IN ('new', 'cancelled') THEN true
    WHEN v_from_status = 'new' AND p_to_status IN ('preparing', 'cancelled') THEN true
    WHEN v_from_status = 'preparing' AND p_to_status IN ('ready', 'cancelled') THEN true
    WHEN v_from_status = 'ready' AND p_to_status IN ('served', 'cancelled') THEN true
    ELSE false
  END;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Invalid order status transition: % -> %', v_from_status, p_to_status;
  END IF;

  UPDATE public.orders
  SET
    status = p_to_status,
    paid_at = CASE WHEN p_to_status = 'new' AND paid_at IS NULL THEN now() ELSE paid_at END,
    updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.order_events (
    tenant_id, order_id, from_status, to_status, actor_type, actor_id, metadata
  ) VALUES (
    v_order.tenant_id, v_order.id, v_from_status, p_to_status, p_actor_type, p_actor_id, p_metadata
  );

  RETURN v_order;
END;
$$;

-- Atomic idempotent payment capture + order transition in one transaction
CREATE OR REPLACE FUNCTION public.capture_payment_and_advance_order(
  p_event_id text,
  p_provider text,
  p_event_type text,
  p_order_id uuid,
  p_provider_payment_id text,
  p_amount_paise integer,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_existing_event public.webhook_events;
BEGIN
  -- 1. Idempotency check
  SELECT * INTO v_existing_event
  FROM public.webhook_events
  WHERE event_id = p_event_id;

  IF FOUND THEN
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
    RETURN jsonb_build_object(
      'idempotent', true,
      'order_id', p_order_id,
      'status', v_order.status
    );
  END IF;

  -- 2. Lock and verify order + amount
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found', p_order_id;
  END IF;

  IF v_order.total_paise <> p_amount_paise THEN
    RAISE EXCEPTION 'Amount mismatch: expected %, got %', v_order.total_paise, p_amount_paise;
  END IF;

  -- 3. Record webhook event
  INSERT INTO public.webhook_events (event_id, tenant_id, provider, event_type, payload)
  VALUES (p_event_id, v_order.tenant_id, p_provider, p_event_type, p_payload);

  -- 4. Update or insert payment record
  UPDATE public.payments
  SET
    status = 'captured',
    provider_payment_id = COALESCE(p_provider_payment_id, provider_payment_id),
    raw_response = p_payload,
    updated_at = now()
  WHERE order_id = p_order_id AND status <> 'captured';

  IF NOT FOUND THEN
    INSERT INTO public.payments (
      tenant_id, order_id, provider, provider_payment_id, amount_paise, status, raw_response
    ) VALUES (
      v_order.tenant_id, p_order_id, p_provider, p_provider_payment_id, p_amount_paise, 'captured', p_payload
    );
  END IF;

  -- 5. Transition pending_payment -> new via status machine
  IF v_order.status = 'pending_payment' THEN
    v_order := public.transition_order_status(
      p_order_id,
      'new',
      'webhook',
      p_provider,
      jsonb_build_object('event_id', p_event_id, 'payment_id', p_provider_payment_id)
    );
  END IF;

  RETURN jsonb_build_object(
    'idempotent', false,
    'order_id', v_order.id,
    'status', v_order.status
  );
END;
$$;

-- ============================================================================
-- 4. REALTIME BROADCAST TRIGGERS (Private Channels)
-- ============================================================================

-- Broadcast order updates to tenant:{id}:kitchen and order:{id}
CREATE OR REPLACE FUNCTION public.broadcast_order_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payload jsonb;
BEGIN
  v_payload := jsonb_build_object(
    'id', NEW.id,
    'tenant_id', NEW.tenant_id,
    'table_id', NEW.table_id,
    'status', NEW.status,
    'total_paise', NEW.total_paise,
    'updated_at', NEW.updated_at,
    'paid_at', NEW.paid_at
  );

  -- Notify customer tracking channel
  PERFORM realtime.send(
    v_payload,
    'order_updated',
    'order:' || NEW.id::text,
    true
  );

  -- Notify kitchen channel when order is active or changed after payment
  IF NEW.status <> 'pending_payment' THEN
    PERFORM realtime.send(
      v_payload,
      'kitchen_order_updated',
      'tenant:' || NEW.tenant_id::text || ':kitchen',
      true
    );
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_broadcast_order_changes
  AFTER INSERT OR UPDATE OF status, updated_at ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.broadcast_order_changes();

-- Broadcast menu item availability changes to tenant:{id}:menu
CREATE OR REPLACE FUNCTION public.broadcast_menu_item_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM realtime.send(
    jsonb_build_object(
      'type', 'item',
      'id', NEW.id,
      'tenant_id', NEW.tenant_id,
      'is_available', NEW.is_available,
      'price_paise', NEW.price_paise,
      'name', NEW.name
    ),
    'menu_updated',
    'tenant:' || NEW.tenant_id::text || ':menu',
    true
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_broadcast_menu_item_changes
  AFTER INSERT OR UPDATE OF is_available, price_paise, name ON public.items
  FOR EACH ROW
  EXECUTE FUNCTION public.broadcast_menu_item_changes();

-- Broadcast brand changes to tenant:{id}:menu
CREATE OR REPLACE FUNCTION public.broadcast_tenant_brand_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM realtime.send(
    jsonb_build_object(
      'type', 'brand',
      'tenant_id', NEW.id,
      'name', NEW.name,
      'brand', NEW.brand
    ),
    'brand_updated',
    'tenant:' || NEW.id::text || ':menu',
    true
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_broadcast_tenant_brand_changes
  AFTER UPDATE OF name, brand ON public.tenants
  FOR EACH ROW
  EXECUTE FUNCTION public.broadcast_tenant_brand_changes();

-- ============================================================================
-- 5. ROW LEVEL SECURITY (RLS)
-- ============================================================================

ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modifier_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modifiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_modifier_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_item_modifiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_events ENABLE ROW LEVEL SECURITY;

-- Tenants: staff can read/update own tenant
CREATE POLICY "staff_read_own_tenant" ON public.tenants
  FOR SELECT TO authenticated
  USING (public.is_tenant_staff(id));

CREATE POLICY "manager_update_own_tenant" ON public.tenants
  FOR UPDATE TO authenticated
  USING (public.is_tenant_manager(id))
  WITH CHECK (public.is_tenant_manager(id));

-- Staff: staff can read own tenant's staff list
CREATE POLICY "staff_read_own_tenant_staff" ON public.staff
  FOR SELECT TO authenticated
  USING (public.is_tenant_staff(tenant_id));

-- Tables: staff read, manager write
CREATE POLICY "staff_read_tables" ON public.tables
  FOR SELECT TO authenticated
  USING (public.is_tenant_staff(tenant_id));

CREATE POLICY "manager_manage_tables" ON public.tables
  FOR ALL TO authenticated
  USING (public.is_tenant_manager(tenant_id))
  WITH CHECK (public.is_tenant_manager(tenant_id));

-- Categories: staff read, manager write
CREATE POLICY "staff_read_categories" ON public.categories
  FOR SELECT TO authenticated
  USING (public.is_tenant_staff(tenant_id));

CREATE POLICY "manager_manage_categories" ON public.categories
  FOR ALL TO authenticated
  USING (public.is_tenant_manager(tenant_id))
  WITH CHECK (public.is_tenant_manager(tenant_id));

-- Items: staff read, manager write
CREATE POLICY "staff_read_items" ON public.items
  FOR SELECT TO authenticated
  USING (public.is_tenant_staff(tenant_id));

CREATE POLICY "manager_manage_items" ON public.items
  FOR ALL TO authenticated
  USING (public.is_tenant_manager(tenant_id))
  WITH CHECK (public.is_tenant_manager(tenant_id));

-- Modifier groups & modifiers: staff read, manager write
CREATE POLICY "staff_read_modifier_groups" ON public.modifier_groups
  FOR SELECT TO authenticated
  USING (public.is_tenant_staff(tenant_id));

CREATE POLICY "manager_manage_modifier_groups" ON public.modifier_groups
  FOR ALL TO authenticated
  USING (public.is_tenant_manager(tenant_id))
  WITH CHECK (public.is_tenant_manager(tenant_id));

CREATE POLICY "staff_read_modifiers" ON public.modifiers
  FOR SELECT TO authenticated
  USING (public.is_tenant_staff(tenant_id));

CREATE POLICY "manager_manage_modifiers" ON public.modifiers
  FOR ALL TO authenticated
  USING (public.is_tenant_manager(tenant_id))
  WITH CHECK (public.is_tenant_manager(tenant_id));

CREATE POLICY "staff_read_item_modifier_groups" ON public.item_modifier_groups
  FOR SELECT TO authenticated
  USING (public.is_tenant_staff(tenant_id));

CREATE POLICY "manager_manage_item_modifier_groups" ON public.item_modifier_groups
  FOR ALL TO authenticated
  USING (public.is_tenant_manager(tenant_id))
  WITH CHECK (public.is_tenant_manager(tenant_id));

-- Orders & order lines: staff read own tenant
CREATE POLICY "staff_read_orders" ON public.orders
  FOR SELECT TO authenticated
  USING (public.is_tenant_staff(tenant_id));

CREATE POLICY "staff_read_order_items" ON public.order_items
  FOR SELECT TO authenticated
  USING (public.is_tenant_staff(tenant_id));

CREATE POLICY "staff_read_order_item_modifiers" ON public.order_item_modifiers
  FOR SELECT TO authenticated
  USING (public.is_tenant_staff(tenant_id));

CREATE POLICY "staff_read_payments" ON public.payments
  FOR SELECT TO authenticated
  USING (public.is_tenant_staff(tenant_id));

CREATE POLICY "staff_read_order_events" ON public.order_events
  FOR SELECT TO authenticated
  USING (public.is_tenant_staff(tenant_id));

-- Realtime Authorization on realtime.messages
-- 1. Staff can subscribe to tenant:{id}:kitchen and order:{id} for their tenant
-- 2. Customers can subscribe to order:{id} if header x-order-token matches orders.order_token
-- 3. Customers & staff can subscribe to tenant:{id}:menu
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "staff_realtime_kitchen" ON realtime.messages
  FOR SELECT TO authenticated
  USING (
    realtime.topic() LIKE 'tenant:%:kitchen'
    AND public.is_tenant_staff(split_part(realtime.topic(), ':', 2)::uuid)
  );

CREATE POLICY "public_realtime_menu" ON realtime.messages
  FOR SELECT TO anon, authenticated
  USING (
    realtime.topic() LIKE 'tenant:%:menu'
  );

CREATE POLICY "order_realtime_by_token_or_staff" ON realtime.messages
  FOR SELECT TO anon, authenticated
  USING (
    realtime.topic() LIKE 'order:%'
    AND (
      EXISTS (
        SELECT 1 FROM public.orders o
        WHERE o.id = split_part(realtime.topic(), ':', 2)::uuid
          AND (
            public.is_tenant_staff(o.tenant_id)
            OR o.order_token = (current_setting('request.headers', true)::jsonb ->> 'x-order-token')
          )
      )
    )
  );

-- ============================================================================
-- 6. SQL ANALYTICS VIEWS (Admin Sales View, IST / Asia/Kolkata)
-- ============================================================================

CREATE OR REPLACE VIEW public.v_daily_sales_summary
WITH (security_invoker = true) AS
SELECT
  tenant_id,
  (created_at AT TIME ZONE 'Asia/Kolkata')::date AS order_date,
  COUNT(*)::integer AS order_count,
  COALESCE(SUM(total_paise), 0)::bigint AS revenue_paise,
  COALESCE(ROUND(AVG(total_paise)), 0)::bigint AS avg_order_value_paise
FROM public.orders
WHERE status IN ('new', 'preparing', 'ready', 'served')
GROUP BY tenant_id, (created_at AT TIME ZONE 'Asia/Kolkata')::date;

CREATE OR REPLACE VIEW public.v_top_items_today
WITH (security_invoker = true) AS
SELECT
  oi.tenant_id,
  oi.item_id,
  oi.item_name,
  SUM(oi.quantity)::integer AS quantity_sold,
  SUM(oi.line_total_paise)::bigint AS revenue_paise
FROM public.order_items oi
JOIN public.orders o ON o.id = oi.order_id
WHERE o.status IN ('new', 'preparing', 'ready', 'served')
  AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date
GROUP BY oi.tenant_id, oi.item_id, oi.item_name;

CREATE OR REPLACE VIEW public.v_hourly_revenue_today
WITH (security_invoker = true) AS
SELECT
  tenant_id,
  EXTRACT(HOUR FROM (created_at AT TIME ZONE 'Asia/Kolkata'))::integer AS hour_of_day,
  COUNT(*)::integer AS order_count,
  COALESCE(SUM(total_paise), 0)::bigint AS revenue_paise
FROM public.orders
WHERE status IN ('new', 'preparing', 'ready', 'served')
  AND (created_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date
GROUP BY tenant_id, EXTRACT(HOUR FROM (created_at AT TIME ZONE 'Asia/Kolkata'))::integer;
