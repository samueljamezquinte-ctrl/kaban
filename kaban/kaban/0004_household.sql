-- Kaban, Phase 5: household sharing. Run once, after 0003_cards.sql.
begin;

-- Members of the same household can see each other's display name.
create policy read_household_profiles on public.profiles for select to authenticated
  using (exists (select 1 from public.household_members m where m.user_id = profiles.id and public.is_member(m.household_id)));

create table public.household_invites (
  code text primary key,
  household_id uuid not null references public.households on delete cascade,
  expires_at timestamptz not null
);
-- No policies: the app can only reach invites through the functions below.
alter table public.household_invites enable row level security;
revoke all on public.household_invites from anon, authenticated;

-- A new household with the starter categories, for one person.
create function public.seed_household(u uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  h uuid; p uuid; i int := 0; j int; k text; grp record;
begin
  insert into public.households default values returning id into h;
  insert into public.household_members (household_id, user_id) values (h, u);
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
end $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  perform public.seed_household(new.id);
  return new;
end $$;

create function public.create_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare h uuid; c text;
begin
  select household_id into h from public.household_members where user_id = auth.uid() and role = 'owner';
  if h is null then raise exception 'Only the household owner can invite.'; end if;
  if (select count(*) from public.household_members where household_id = h) >= 2 then
    raise exception 'This household already has two people.';
  end if;
  delete from public.household_invites where household_id = h or expires_at < now();
  c := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  insert into public.household_invites values (c, h, now() + interval '48 hours');
  return c;
end $$;

create function public.join_household(invite text) returns void
language plpgsql security definer set search_path = '' as $$
declare target uuid; mine uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  select household_id into target from public.household_invites
    where code = upper(trim(invite)) and expires_at > now() for update;
  if target is null then raise exception 'That code is wrong or has expired.'; end if;
  perform 1 from public.households where id = target for update;
  select household_id into mine from public.household_members where user_id = auth.uid();
  if mine = target then raise exception 'You are already in this household.'; end if;
  if (select count(*) from public.household_members where household_id = target) >= 2 then
    raise exception 'That household already has two people.';
  end if;
  -- Never throw away records: only an unused household can be left behind.
  if exists (select 1 from public.accounts where household_id = mine)
     or exists (select 1 from public.funds where household_id = mine)
     or exists (select 1 from public.budgets where household_id = mine)
     or exists (select 1 from public.transactions where household_id = mine)
     or (select count(*) from public.household_members where household_id = mine) > 1 then
    raise exception 'This sign-in already has its own records. Join with a new sign-in instead.';
  end if;
  delete from public.household_members where user_id = auth.uid();
  delete from public.households where id = mine;
  insert into public.household_members (household_id, user_id, role) values (target, auth.uid(), 'member');
  delete from public.household_invites where household_id = target;
end $$;

-- The partner leaves, or the owner removes them. Shared records stay with the household.
create function public.end_membership(who uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  select household_id into h from public.household_members where user_id = who and role = 'member';
  if h is null or not (who = auth.uid() or exists (
      select 1 from public.household_members where household_id = h and user_id = auth.uid() and role = 'owner')) then
    raise exception 'Not allowed.';
  end if;
  delete from public.household_members where user_id = who;
  perform public.seed_household(who);
end $$;

revoke execute on function public.seed_household(uuid), public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.create_invite(), public.join_household(text), public.end_membership(uuid) from public, anon;
grant execute on function public.create_invite(), public.join_household(text), public.end_membership(uuid) to authenticated;

commit;
