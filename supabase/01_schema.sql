-- =====================================================================
--  Alquiler Vectra · KLN989 — esquema Supabase (PostgreSQL)
--  Ejecutar en el SQL Editor de Supabase antes de 02_seed.sql.
--  Es idempotente: se puede volver a ejecutar sin perder datos.
-- =====================================================================

-- ---------- Tablas ---------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  display_name text not null,
  role text not null check (role in ('owner', 'driver')),
  created_at timestamptz not null default now()
);

-- Un solo contrato en esta versión (índice singleton).
create table if not exists public.contracts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  start_date date not null,
  term_months integer not null default 12 check (term_months > 0),
  weekly_uf_units numeric(12, 2) not null default 110 check (weekly_uf_units > 0),
  debt_first_installment numeric(14, 2) not null default 0 check (debt_first_installment >= 0),
  debt_regular_installment numeric(14, 2) not null default 0 check (debt_regular_installment >= 0),
  debt_regular_count integer not null default 26 check (debt_regular_count >= 0),
  notes text,
  updated_at timestamptz not null default now()
);
create unique index if not exists contracts_single_row on public.contracts ((true));

create table if not exists public.uf_rates (
  id uuid primary key default gen_random_uuid(),
  effective_from date not null unique,
  value numeric(14, 2) not null check (value > 0),
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.interest_rates (
  id uuid primary key default gen_random_uuid(),
  effective_from date not null unique,
  rate_percent numeric(12, 6) not null check (rate_percent > 0 and rate_percent < 1000),
  basis text not null check (basis in ('monthly', 'annual')),
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.weeks (
  id uuid primary key default gen_random_uuid(),
  week_no integer not null unique check (week_no between 1 and 104),
  start_date date not null unique,
  end_date date not null,
  debt_installment numeric(14, 2) not null default 0 check (debt_installment >= 0),
  tolls numeric(14, 2) not null default 0 check (tolls >= 0),
  extra_charges numeric(14, 2) not null default 0 check (extra_charges >= 0),
  discounts numeric(14, 2) not null default 0 check (discounts >= 0),
  notes text,
  updated_at timestamptz not null default now(),
  constraint weeks_seven_days check (end_date = start_date + 6)
);
create index if not exists weeks_start_date_idx on public.weeks (start_date);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  payment_date date not null,
  amount numeric(14, 2) not null check (amount > 0),
  method text,
  reference text,
  notes text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payments_payment_date_idx on public.payments (payment_date, created_at);

-- ---------- Funciones ------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'owner'
  );
$$;

revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated, service_role;

-- "Miembro autorizado": existe una fila en profiles con rol owner o driver.
-- Se usa en TODAS las políticas de lectura para que una cuenta de Auth sin perfil
-- (por ejemplo un registro público no deseado) no pueda leer ningún dato.
create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role in ('owner', 'driver')
  );
$$;

revoke all on function public.is_member() from public;
grant execute on function public.is_member() to authenticated, service_role;

drop trigger if exists contracts_set_updated_at on public.contracts;
create trigger contracts_set_updated_at
  before update on public.contracts
  for each row execute function public.set_updated_at();

drop trigger if exists weeks_set_updated_at on public.weeks;
create trigger weeks_set_updated_at
  before update on public.weeks
  for each row execute function public.set_updated_at();

drop trigger if exists payments_set_updated_at on public.payments;
create trigger payments_set_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

-- ---------- Permisos y Row Level Security -----------------------------

-- Privilegios básicos: sólo usuarios autenticados (nunca anon).
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on
  public.profiles, public.contracts, public.uf_rates,
  public.interest_rates, public.weeks, public.payments
  to authenticated;

-- service_role (sólo scripts locales de administración) necesita permisos de tabla
-- aunque las políticas RLS no se le apliquen.
grant all privileges on
  public.profiles, public.contracts, public.uf_rates,
  public.interest_rates, public.weeks, public.payments
  to service_role;

alter table public.profiles enable row level security;
alter table public.contracts enable row level security;
alter table public.uf_rates enable row level security;
alter table public.interest_rates enable row level security;
alter table public.weeks enable row level security;
alter table public.payments enable row level security;

-- Lectura: SOLO un usuario autenticado que tenga perfil autorizado (dueño o conductor).
-- Si un usuario de Auth no tiene fila en profiles, RLS le deniega todo.
drop policy if exists profiles_select_authenticated on public.profiles;
drop policy if exists profiles_select_member on public.profiles;
create policy profiles_select_member on public.profiles
  for select to authenticated using (public.is_owner() or id = auth.uid());

drop policy if exists contracts_select_authenticated on public.contracts;
drop policy if exists contracts_select_member on public.contracts;
create policy contracts_select_member on public.contracts
  for select to authenticated using (public.is_member());

drop policy if exists uf_rates_select_authenticated on public.uf_rates;
drop policy if exists uf_rates_select_member on public.uf_rates;
create policy uf_rates_select_member on public.uf_rates
  for select to authenticated using (public.is_member());

drop policy if exists interest_rates_select_authenticated on public.interest_rates;
drop policy if exists interest_rates_select_member on public.interest_rates;
create policy interest_rates_select_member on public.interest_rates
  for select to authenticated using (public.is_member());

drop policy if exists weeks_select_authenticated on public.weeks;
drop policy if exists weeks_select_member on public.weeks;
create policy weeks_select_member on public.weeks
  for select to authenticated using (public.is_member());

drop policy if exists payments_select_authenticated on public.payments;
drop policy if exists payments_select_member on public.payments;
create policy payments_select_member on public.payments
  for select to authenticated using (public.is_member());

-- Escritura: SOLO dueño (role = 'owner' en profiles).
-- El conductor no tiene políticas de escritura: cualquier INSERT/UPDATE/DELETE
-- suyo es rechazado por RLS.
drop policy if exists contracts_write_owner on public.contracts;
create policy contracts_write_owner on public.contracts
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists uf_rates_write_owner on public.uf_rates;
create policy uf_rates_write_owner on public.uf_rates
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists interest_rates_write_owner on public.interest_rates;
create policy interest_rates_write_owner on public.interest_rates
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists weeks_write_owner on public.weeks;
create policy weeks_write_owner on public.weeks
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists payments_write_owner on public.payments;
create policy payments_write_owner on public.payments
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

-- ---------- Realtime (actualización en vivo del conductor) -----------
-- Si la publicación no existe (p. ej. otra instalación), no hace nada.
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['weeks', 'payments', 'uf_rates', 'interest_rates', 'contracts']
    loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end
$$;
