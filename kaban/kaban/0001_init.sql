-- Kaban, Phase 1. Run once in Supabase > SQL Editor.
-- Money is stored as whole centavos (bigint).
begin;

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'My household',
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index on public.household_members (user_id);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  owner_user_id uuid default auth.uid() references auth.users on delete set null,
  name text not null check (length(trim(name)) between 1 and 80),
  institution text not null default '',
  type text not null check (type in ('savings','checking','digital','ewallet','cash','investment','other')),
  opening_balance bigint not null default 0 check (abs(opening_balance) <= 1000000000000),
  owner_label text not null default '',
  color text not null default '#3e6b52',
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, id)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  parent_id uuid,
  kind text not null default 'expense' check (kind in ('expense','income')),
  name text not null check (length(trim(name)) between 1 and 60),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, id),
  foreign key (household_id, parent_id) references public.categories (household_id, id) on delete cascade,
  check (parent_id is distinct from id)
);
create index on public.categories (household_id, parent_id);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  owner_user_id uuid default auth.uid() references auth.users on delete set null,
  type text not null check (type in ('expense','income','transfer','adjustment')),
  amount bigint not null check (abs(amount) <= 1000000000000 and (case when type = 'adjustment' then amount <> 0 else amount > 0 end)),
  date date not null,
  time time not null default '12:00',
  account_id uuid not null,
  to_account_id uuid,
  category_id uuid,
  merchant text not null default '',
  payment_method text not null default '',
  description text not null default '',
  notes text not null default '',
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Composite keys make it impossible to point at another household's account or category.
  foreign key (household_id, account_id) references public.accounts (household_id, id),
  foreign key (household_id, to_account_id) references public.accounts (household_id, id),
  foreign key (household_id, category_id) references public.categories (household_id, id) on delete set null (category_id),
  check ((type = 'transfer') = (to_account_id is not null)),
  check (to_account_id is distinct from account_id)
);
create index on public.transactions (household_id, date desc);
create index on public.transactions (account_id);
create index on public.transactions (to_account_id);
create index on public.transactions (category_id);

create function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger touch before update on public.accounts for each row execute function public.touch_updated_at();
create trigger touch before update on public.categories for each row execute function public.touch_updated_at();
create trigger touch before update on public.transactions for each row execute function public.touch_updated_at();

-- Row Level Security: you only ever see your own household.
create function public.is_member(h uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.household_members m where m.household_id = h and m.user_id = auth.uid())
$$;

alter table public.households enable row level security;
alter table public.profiles enable row level security;
alter table public.household_members enable row level security;
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;

create policy own_profile on public.profiles for all to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy read_household on public.households for select to authenticated using (public.is_member(id));
-- Membership is read-only from the app, so nobody can add themselves to another household.
create policy read_members on public.household_members for select to authenticated using (public.is_member(household_id));
create policy household_rows on public.accounts for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy household_rows on public.categories for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy household_rows on public.transactions for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on public.accounts, public.categories, public.transactions, public.profiles to authenticated;
revoke insert, update, delete on public.households, public.household_members from authenticated;
grant select on public.households, public.household_members to authenticated;

-- Every new sign-up gets a household and starter categories.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  h uuid; p uuid; i int := 0; j int; k text; grp record;
begin
  insert into public.profiles (id) values (new.id);
  insert into public.households default values returning id into h;
  insert into public.household_members (household_id, user_id) values (h, new.id);
  for grp in select * from (values
    ('Household', array['Rent','Electricity','Water','Internet','Groceries','Home improvement']),
    ('Transportation', array['Gas','Public transportation','Grab','Maintenance']),
    ('Health & Fitness', array['Gym','Supplements','Fitness equipment','Race registrations','Medical expenses']),
    ('Lifestyle', array['Personal allowance','Dates','Eating out','Travel','Entertainment','Fellowship']),
    ('Financial', array['Insurance','Debt payments','Giving'])
  ) as g(name, kids) loop
    insert into public.categories (household_id, name, sort_order) values (h, grp.name, i) returning id into p;
    j := 0;
    foreach k in array grp.kids loop
      insert into public.categories (household_id, parent_id, name, sort_order) values (h, p, k, j);
      j := j + 1;
    end loop;
    i := i + 1;
  end loop;
  i := 0;
  foreach k in array array['Salary','Business','Interest','Other income'] loop
    insert into public.categories (household_id, kind, name, sort_order) values (h, 'income', k, i);
    i := i + 1;
  end loop;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

commit;
