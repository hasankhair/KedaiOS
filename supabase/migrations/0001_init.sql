-- KedaiOS — initial schema (PostgreSQL / Supabase)
-- Money is stored as integer sen (bigint). Business dates are DATE in Asia/Kuala_Lumpur; timestamps are timestamptz.
-- Every business-owned table carries business_id and is protected by Row Level Security.

create extension if not exists "pgcrypto";

-- ---------- users & businesses ----------
create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  email text not null,
  created_at timestamptz not null default now()
);

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users (id) on delete restrict,
  name text not null check (length(name) between 1 and 120),
  owner_name text not null default '',
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  registration_no text not null default '',
  logo_url text,
  currency char(3) not null default 'MYR' check (currency = 'MYR'),
  timezone text not null default 'Asia/Kuala_Lumpur',
  created_at timestamptz not null default now()
);
create index businesses_owner_idx on public.businesses (owner_id);

create table public.business_members (
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  role text not null check (role in ('owner', 'staff')),
  primary key (business_id, user_id)
);

create table public.business_settings (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  order_prefix text not null default 'ORD',
  next_order_seq integer not null default 1 check (next_order_seq > 0),
  invoice_prefix text not null default 'INV',
  next_invoice_seq integer not null default 1 check (next_invoice_seq > 0),
  invoice_due_days integer not null default 14 check (invoice_due_days between 0 and 365),
  payment_instructions text not null default '',
  tax_enabled boolean not null default false,
  tax_label text not null default 'SST',
  tax_rate_bps integer not null default 0 check (tax_rate_bps between 0 and 5000),
  tax_registration_no text not null default '',
  language text not null default 'en' check (language in ('en', 'ms')),
  low_stock_alerts boolean not null default true,
  check (not tax_enabled or (tax_rate_bps > 0 and tax_registration_no <> ''))
);

-- Membership helper used by every RLS policy.
create or replace function public.is_business_member(b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.business_members m where m.business_id = b and m.user_id = auth.uid());
$$;

-- ---------- catalogue ----------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  unique (business_id, name)
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  phone text not null default '',
  address text not null default '',
  created_at timestamptz not null default now(),
  unique (business_id, name)
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);
create index customers_business_phone_idx on public.customers (business_id, phone);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  category_id uuid references public.categories (id) on delete set null,
  name text not null check (length(name) between 1 and 120),
  sku text not null,
  description text not null default '',
  cost_sen bigint check (cost_sen >= 0),            -- NULL = unknown cost (reported, never treated as 0)
  price_sen bigint not null check (price_sen >= 0),
  stock integer not null default 0 check (stock >= 0),
  min_stock integer not null default 0 check (min_stock >= 0),
  unit text not null default 'unit',
  image_url text,
  aliases text[] not null default '{}',
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index products_business_sku_uidx on public.products (business_id, lower(sku));
create index products_business_idx on public.products (business_id) where not archived;

-- ---------- orders ----------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  number text not null,
  customer_id uuid references public.customers (id) on delete set null,
  customer_name text not null default '',
  customer_phone text not null default '',
  customer_address text not null default '',
  status text not null check (status in ('draft', 'pending', 'confirmed', 'processing', 'completed', 'cancelled')),
  discount_sen bigint not null default 0 check (discount_sen >= 0),
  delivery_charge_sen bigint not null default 0 check (delivery_charge_sen >= 0),
  delivery_date date,
  delivery_address text not null default '',
  notes text not null default '',
  source text not null check (source in ('manual', 'paste', 'screenshot', 'voice')),
  fingerprint text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  confirmed_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  unique (business_id, number)
);
create index orders_business_status_idx on public.orders (business_id, status);
create index orders_business_created_idx on public.orders (business_id, created_at desc);
create index orders_business_completed_idx on public.orders (business_id, completed_at) where status = 'completed';
create index orders_fingerprint_idx on public.orders (business_id, fingerprint, created_at);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  product_id uuid references public.products (id) on delete restrict,
  name text not null,
  quantity integer not null check (quantity > 0),
  unit_price_sen bigint not null check (unit_price_sen >= 0),
  unit_cost_sen bigint check (unit_cost_sen >= 0)  -- COGS snapshot at confirmation
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);

-- ---------- inventory ----------
create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete restrict,
  type text not null check (type in ('opening', 'purchase', 'sale', 'adjustment', 'return', 'cancellation_reversal')),
  quantity integer not null check (quantity <> 0),
  unit_cost_sen bigint,
  balance_after integer not null check (balance_after >= 0),
  reference_type text not null check (reference_type in ('order', 'expense', 'manual', 'import')),
  reference_id uuid,
  idempotency_key text not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  unique (business_id, idempotency_key)              -- prevents double deduction / double reversal
);
create index movements_product_idx on public.inventory_movements (product_id, created_at desc);
create index movements_reference_idx on public.inventory_movements (reference_type, reference_id);

-- ---------- expenses ----------
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('operating', 'inventory_purchase')),
  category text not null check (category in ('inventory_purchases', 'rent', 'utilities', 'transport', 'marketing', 'salaries', 'equipment', 'other')),
  description text not null check (length(description) between 1 and 200),
  amount_sen bigint not null check (amount_sen > 0),
  date date not null,
  supplier_id uuid references public.suppliers (id) on delete set null,
  receipt_image_path text,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'inventory_purchase') = (category = 'inventory_purchases'))
);
create index expenses_business_date_idx on public.expenses (business_id, date desc);

create table public.expense_purchase_items (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  line_no integer not null,
  product_id uuid not null references public.products (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  unit_cost_sen bigint not null check (unit_cost_sen >= 0),
  primary key (expense_id, line_no)
);

-- ---------- invoices & payments ----------
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  number text not null,
  order_id uuid unique references public.orders (id) on delete restrict,   -- at most one invoice per order
  customer_name text not null,
  customer_phone text not null default '',
  customer_address text not null default '',
  issue_date date not null,
  due_date date not null check (due_date >= issue_date),
  discount_sen bigint not null default 0 check (discount_sen >= 0),
  delivery_charge_sen bigint not null default 0 check (delivery_charge_sen >= 0),
  tax_label text not null default '',
  tax_rate_bps integer not null default 0 check (tax_rate_bps >= 0),
  tax_sen bigint not null default 0 check (tax_sen >= 0),
  subtotal_sen bigint not null check (subtotal_sen >= 0),
  total_sen bigint not null check (total_sen >= 0),
  paid_sen bigint not null default 0 check (paid_sen >= 0 and paid_sen <= total_sen),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, number)
);
create index invoices_business_due_idx on public.invoices (business_id, due_date);

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  description text not null,
  quantity integer not null check (quantity > 0),
  unit_price_sen bigint not null check (unit_price_sen >= 0)
);
create index invoice_items_invoice_idx on public.invoice_items (invoice_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  amount_sen bigint not null check (amount_sen > 0),
  date date not null,
  method text not null check (method in ('cash', 'bank_transfer', 'duitnow', 'ewallet', 'card', 'other')),
  reference text not null default '',
  created_at timestamptz not null default now()
);
create index payments_invoice_idx on public.payments (invoice_id);

-- ---------- logs & notifications ----------
create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  type text not null,
  message text not null,
  entity_type text,
  entity_id uuid,
  created_at timestamptz not null default now()
);
create index activity_business_created_idx on public.activity_logs (business_id, created_at desc);

create table public.ai_processing_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  source text not null check (source in ('paste', 'screenshot', 'voice', 'receipt', 'assistant')),
  mode text not null check (mode in ('order', 'receipt', 'assistant')),
  engine text not null check (engine in ('llm', 'rules')),
  model text,
  overall_confidence numeric(4, 3) check (overall_confidence between 0 and 1),
  status text not null check (status in ('success', 'error', 'fallback')),
  message text not null default '',
  duration_ms integer not null default 0,
  input_preview text not null default '' check (length(input_preview) <= 200),
  created_at timestamptz not null default now()
);
create index ai_logs_business_created_idx on public.ai_processing_logs (business_id, created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  type text not null check (type in ('low_stock', 'out_of_stock', 'info')),
  message text not null,
  product_id uuid references public.products (id) on delete cascade,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------- Row Level Security ----------
alter table public.users enable row level security;
create policy users_self on public.users for all using (id = auth.uid()) with check (id = auth.uid());

alter table public.businesses enable row level security;
create policy businesses_member_read on public.businesses for select using (public.is_business_member(id));
create policy businesses_owner_write on public.businesses for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table public.business_members enable row level security;
create policy members_read on public.business_members for select using (user_id = auth.uid() or public.is_business_member(business_id));

do $$
declare t text;
begin
  foreach t in array array[
    'business_settings', 'categories', 'suppliers', 'customers', 'products', 'orders', 'order_items',
    'inventory_movements', 'expenses', 'expense_purchase_items', 'invoices', 'invoice_items', 'payments',
    'activity_logs', 'ai_processing_logs', 'notifications'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all using (public.is_business_member(business_id)) with check (public.is_business_member(business_id))',
      t || '_member_access', t
    );
  end loop;
end $$;

-- Stock movements are append-only: no updates or deletes from clients.
create policy movements_no_update on public.inventory_movements as restrictive for update using (false);
create policy movements_no_delete on public.inventory_movements as restrictive for delete using (false);
