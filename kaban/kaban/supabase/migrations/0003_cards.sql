-- Kaban, Phase 3: credit cards, loans, installments. Run once, after 0002.
-- Only adds new things; existing records are not changed.
-- Never store full card numbers or CVVs.
begin;

alter table public.accounts drop constraint accounts_type_check;
alter table public.accounts
  add constraint accounts_type_check check (type in ('savings','checking','digital','ewallet','cash','investment','other','credit','loan')),
  add column credit_limit bigint check (credit_limit between 0 and 1000000000000),
  add column statement_day int check (statement_day between 1 and 31),
  add column due_day int check (due_day between 1 and 31),
  add column min_percent int check (min_percent between 0 and 100),
  add column min_amount bigint check (min_amount between 0 and 1000000000000),
  add column tracked_since date,
  add constraint card_needs_dates check (type <> 'credit' or (statement_day is not null and due_day is not null and tracked_since is not null));

alter table public.transactions add constraint transactions_household_id_id_key unique (household_id, id);

create table public.installments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  card_id uuid not null,
  transaction_id uuid,
  name text not null default '',
  total bigint not null check (total > 0 and total <= 1000000000000),
  months int not null check (months between 2 and 60),
  start_date date not null,
  created_at timestamptz not null default now(),
  foreign key (household_id, card_id) references public.accounts (household_id, id),
  foreign key (household_id, transaction_id) references public.transactions (household_id, id) on delete cascade
);
create index on public.installments (card_id);

alter table public.installments enable row level security;
create policy household_rows on public.installments for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
revoke all on public.installments from anon;
grant select, insert, update, delete on public.installments to authenticated;

commit;
