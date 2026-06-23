-- =============================================
-- HRR APARTMENT APP — SUPABASE SCHEMA
-- Run this entire file in Supabase SQL Editor
-- =============================================

-- 1. FLATS & RESIDENTS
create table if not exists flats (
  id uuid primary key default gen_random_uuid(),
  flat_no text not null unique,
  resident_name text not null,
  mobile text not null,
  whatsapp text,
  email text,
  role text not null check (role in ('owner','tenant')),
  owner_name text,
  owner_contact text,
  move_in_date date,
  flat_status text not null default 'occupied' check (flat_status in ('occupied','vacant')),
  num_members integer default 1,
  login_username text not null unique,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 2. USER ROLES (tracks who is president/treasurer)
create table if not exists user_roles (
  id uuid primary key default gen_random_uuid(),
  flat_no text not null references flats(flat_no),
  role text not null check (role in ('owner','president','treasurer')),
  created_at timestamptz default now()
);

-- 3. MONTHS (each maintenance cycle — past or current)
create table if not exists months (
  id uuid primary key default gen_random_uuid(),
  month_label text not null,        -- e.g. "June 2025"
  month_date date not null,         -- first day of the month
  maintenance_amount numeric not null default 0,
  opening_balance numeric not null default 0,
  is_current boolean default false,
  created_at timestamptz default now()
);

-- 4. MAINTENANCE PAYMENTS
create table if not exists maintenance_payments (
  id uuid primary key default gen_random_uuid(),
  month_id uuid not null references months(id) on delete cascade,
  flat_no text not null references flats(flat_no),
  amount numeric not null,
  payment_mode text not null check (payment_mode in ('cash','online')),
  screenshot_url text,
  screenshot_path text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  submitted_at timestamptz default now(),
  reviewed_at timestamptz,
  reviewed_by text,
  rejection_reason text,
  trash_scheduled_at timestamptz,
  created_at timestamptz default now()
);

-- 5. CUSTOM EXCEL COLUMNS (per month template)
create table if not exists excel_column_configs (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  columns jsonb not null default '[]',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 6. EXPENSES
create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  month_id uuid references months(id) on delete cascade,
  event_id uuid,
  description text not null,
  amount numeric not null,
  expense_date date not null,
  added_by text,
  created_at timestamptz default now()
);

-- 7. EVENTS
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  contribution_type text not null check (contribution_type in ('fixed','individual')),
  fixed_amount numeric,
  num_months integer not null default 1,
  start_month date not null,
  opening_balance numeric not null default 0,
  is_active boolean default true,
  created_at timestamptz default now()
);

-- 8. EVENT PAYMENTS
create table if not exists event_payments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  flat_no text not null references flats(flat_no),
  month_number integer not null default 1,
  amount numeric not null,
  payment_mode text not null check (payment_mode in ('cash','online')),
  screenshot_url text,
  screenshot_path text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  submitted_at timestamptz default now(),
  reviewed_at timestamptz,
  reviewed_by text,
  trash_scheduled_at timestamptz,
  created_at timestamptz default now()
);

-- 9. EVENT EXPENSES
create table if not exists event_expenses (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  description text not null,
  amount numeric not null,
  expense_date date not null,
  added_by text,
  created_at timestamptz default now()
);

-- 10. TRASHED SCREENSHOTS
create table if not exists trashed_screenshots (
  id uuid primary key default gen_random_uuid(),
  original_path text not null,
  original_url text,
  payment_type text not null check (payment_type in ('maintenance','event')),
  payment_id uuid not null,
  flat_no text,
  trashed_at timestamptz default now(),
  delete_at timestamptz not null,
  restored boolean default false
);

-- =============================================
-- DEFAULT DATA: Insert all 60 flats
-- =============================================
insert into flats (flat_no, resident_name, mobile, role, flat_status, login_username, num_members)
select
  floor_no::text || flat::text as flat_no,
  'Resident ' || floor_no::text || flat::text as resident_name,
  '9999999999' as mobile,
  'owner' as role,
  'occupied' as flat_status,
  'HRR' || floor_no::text || flat::text as login_username,
  1 as num_members
from
  generate_series(1,5) as floor_no,
  generate_series(01,12) as flat
on conflict (flat_no) do nothing;

-- Format flat numbers properly (101-512 with leading zero for single digit flats)
-- Already handled by the series above

-- =============================================
-- DEFAULT EXCEL COLUMN CONFIG
-- =============================================
insert into excel_column_configs (name, columns) values (
  'default',
  '[
    {"key":"flat_no","label":"Flat No","required":true,"editable":false},
    {"key":"resident_name","label":"Resident Name","required":true,"editable":true},
    {"key":"amount","label":"Amount (₹)","required":true,"editable":true},
    {"key":"payment_mode","label":"Payment Mode","required":true,"editable":true},
    {"key":"status","label":"Status","required":true,"editable":true}
  ]'
) on conflict (name) do nothing;

-- =============================================
-- ROW LEVEL SECURITY
-- =============================================
alter table flats enable row level security;
alter table maintenance_payments enable row level security;
alter table months enable row level security;
alter table expenses enable row level security;
alter table events enable row level security;
alter table event_payments enable row level security;
alter table event_expenses enable row level security;
alter table trashed_screenshots enable row level security;
alter table user_roles enable row level security;
alter table excel_column_configs enable row level security;

-- Allow all authenticated users to read flats
create policy "flats_read" on flats for select to authenticated using (true);
create policy "flats_admin_write" on flats for all to authenticated using (true);

-- Maintenance payments
create policy "mp_read_all" on maintenance_payments for select to authenticated using (true);
create policy "mp_insert" on maintenance_payments for insert to authenticated with check (true);
create policy "mp_update" on maintenance_payments for update to authenticated using (true);

-- Months
create policy "months_read" on months for select to authenticated using (true);
create policy "months_write" on months for all to authenticated using (true);

-- Expenses
create policy "expenses_read" on expenses for select to authenticated using (true);
create policy "expenses_write" on expenses for all to authenticated using (true);

-- Events
create policy "events_read" on events for select to authenticated using (true);
create policy "events_write" on events for all to authenticated using (true);

-- Event payments
create policy "ep_read" on event_payments for select to authenticated using (true);
create policy "ep_insert" on event_payments for insert to authenticated with check (true);
create policy "ep_update" on event_payments for update to authenticated using (true);

-- Event expenses
create policy "ee_read" on event_expenses for select to authenticated using (true);
create policy "ee_write" on event_expenses for all to authenticated using (true);

-- Trash
create policy "trash_read" on trashed_screenshots for select to authenticated using (true);
create policy "trash_write" on trashed_screenshots for all to authenticated using (true);

-- User roles
create policy "ur_read" on user_roles for select to authenticated using (true);
create policy "ur_write" on user_roles for all to authenticated using (true);

-- Excel config
create policy "ec_read" on excel_column_configs for select to authenticated using (true);
create policy "ec_write" on excel_column_configs for all to authenticated using (true);

-- =============================================
-- STORAGE BUCKETS
-- =============================================
insert into storage.buckets (id, name, public) values ('screenshots', 'screenshots', false) on conflict do nothing;
insert into storage.buckets (id, name, public) values ('screenshots-trash', 'screenshots-trash', false) on conflict do nothing;

create policy "screenshots_upload" on storage.objects for insert to authenticated with check (bucket_id = 'screenshots');
create policy "screenshots_read" on storage.objects for select to authenticated using (bucket_id = 'screenshots');
create policy "screenshots_delete" on storage.objects for delete to authenticated using (bucket_id = 'screenshots');
create policy "trash_upload" on storage.objects for insert to authenticated with check (bucket_id = 'screenshots-trash');
create policy "trash_read" on storage.objects for select to authenticated using (bucket_id = 'screenshots-trash');
create policy "trash_delete" on storage.objects for delete to authenticated using (bucket_id = 'screenshots-trash');
