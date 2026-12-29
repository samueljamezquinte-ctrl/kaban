-- Kaban, Phase 2: budgets, goals, sinking funds, recurring. Run once, after 0001.
-- Only adds new things; existing records are not changed.
begin;

create table public.funds (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  kind text not null check (kind in ('goal','sinking')),
  name text not null check (length(trim(name)) between 1 and 80),
  target_amount bigint not null check (target_amount > 0 and target_amount <= 1000000000000),
  target_date date,
  monthly_contribution bigint not null default 0 check (monthly_contribution between 0 and 1000000000000),
  account_id uuid,
  status text not null default 'active' check (status in ('active','paused','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, id),
  foreign key (household_id, account_id) references public.accounts (household_id, id)
);

-- Money set aside without moving between accounts. Positive adds, negative releases.
create table public.fund_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  fund_id uuid not null,
  amount bigint not null check (amount <> 0 and abs(amount) <= 1000000000000),
  date date not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  foreign key (household_id, fund_id) references public.funds (household_id, id) on delete cascade
);
create index on public.fund_entries (fund_id);

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  category_id uuid not null,
  period text not null check (period in ('monthly','weekly')),
  start_date date not null,
  amount bigint not null check (amount between 0 and 1000000000000),
  recurring boolean not null default true,
  rollover boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, category_id, period, start_date),
  foreign key (household_id, category_id) references public.categories (household_id, id) on delete cascade
);

create table public.recurring (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  type text not null check (type in ('expense','income','transfer')),
  amount bigint not null check (amount > 0 and amount <= 1000000000000),
  account_id uuid not null,
  to_account_id uuid,
  category_id uuid,
  fund_id uuid,
  fund_withdraw boolean not null default false,
  merchant text not null default '',
  frequency text not null check (frequency in ('weekly','monthly','yearly')),
  next_date date not null,
  anchor_day int not null check (anchor_day between 1 and 31),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (household_id, account_id) references public.accounts (household_id, id),
  foreign key (household_id, to_account_id) references public.accounts (household_id, id),
  foreign key (household_id, category_id) references public.categories (household_id, id) on delete set null (category_id),
  foreign key (household_id, fund_id) references public.funds (household_id, id) on delete set null (fund_id),
  check ((type = 'transfer') = (to_account_id is not null)),
  check (to_account_id is distinct from account_id)
);

-- A transaction can count toward (transfer) or be paid from (expense) a fund.
alter table public.transactions
  add column fund_id uuid,
  add column fund_withdraw boolean not null default false,
  add foreign key (household_id, fund_id) references public.funds (household_id, id) on delete set null (fund_id),
  add check (fund_id is null or type in ('expense','transfer'));
create index on public.transactions (fund_id);

create trigger touch before update on public.funds for each row execute function public.touch_updated_at();
create trigger touch before update on public.budgets for each row execute function public.touch_updated_at();
create trigger touch before update on public.recurring for each row execute function public.touch_updated_at();

do $$
declare t text;
begin
  foreach t in array array['funds','fund_entries','budgets','recurring'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy household_rows on public.%I for all to authenticated using (public.is_member(household_id)) with check (public.is_member(household_id))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

commit;
