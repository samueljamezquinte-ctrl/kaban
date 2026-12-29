\set ON_ERROR_STOP on
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
create function public.expect_fail(q text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then raise notice 'PASS %', label; return; end;
  raise exception 'FAIL %', label;
end $$;
create function public.expect(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL %', label; end if; raise notice 'PASS %', label; end $$;
create temp table ids as select m.user_id, m.household_id,
  (select id from public.categories c where c.household_id = m.household_id and name = 'Household') as cat
  from public.household_members m;
grant select on ids to authenticated, anon;

set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
select expect((select count(*) from households) = 1, 'sign-up creates one visible household');
select expect((select count(*) from categories) = 33, 'starter categories created');
insert into accounts (id, household_id, name, type, opening_balance)
  select '10000000-0000-0000-0000-000000000001', household_id, 'A', 'savings', 1000 from ids where user_id = auth.uid();
insert into accounts (id, household_id, name, type)
  select '10000000-0000-0000-0000-000000000002', household_id, 'A2', 'cash' from ids where user_id = auth.uid();
insert into transactions (id, household_id, type, amount, date, account_id, category_id)
  select '20000000-0000-0000-0000-000000000001', household_id, 'expense', 100, '2026-12-01',
         '10000000-0000-0000-0000-000000000001', cat from ids where user_id = auth.uid();
-- same id again (what a retry does)
insert into transactions (id, household_id, type, amount, date, account_id)
  select '20000000-0000-0000-0000-000000000001', household_id, 'expense', 250, '2026-12-01', '10000000-0000-0000-0000-000000000001'
  from ids where user_id = auth.uid() on conflict (id) do update set amount = excluded.amount;
select expect((select count(*) = 1 and min(amount) = 250 from transactions), 'retry updates instead of duplicating');
select expect_fail($q$ insert into transactions (household_id, type, amount, date, account_id)
  select household_id, 'expense', -1, '2026-12-01', '10000000-0000-0000-0000-000000000001' from ids where user_id = auth.uid() $q$, 'negative expense refused');
select expect_fail($q$ insert into transactions (household_id, type, amount, date, account_id, to_account_id)
  select household_id, 'transfer', 1, '2026-12-01', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001' from ids where user_id = auth.uid() $q$, 'transfer to same account refused');
delete from categories where id = (select cat from ids where user_id = auth.uid());
select expect((select category_id is null and household_id is not null from transactions), 'deleting a category keeps the transaction');
select expect((select count(*) from categories) = 26, 'subcategories removed with parent');

set test.uid = '00000000-0000-0000-0000-00000000000b';
select expect((select count(*) from accounts) = 0, 'other user sees no accounts');
select expect((select count(*) from transactions) = 0, 'other user sees no transactions');
update accounts set name = 'hacked';
delete from transactions;
select expect_fail($q$ insert into accounts (household_id, name, type) select household_id, 'x', 'cash' from ids where user_id <> auth.uid() $q$, 'cannot write into another household');
select expect_fail($q$ insert into transactions (household_id, type, amount, date, account_id)
  select household_id, 'expense', 1, '2026-12-01', '10000000-0000-0000-0000-000000000001' from ids where user_id = auth.uid() $q$, 'cannot use another household''s account');
select expect_fail($q$ insert into household_members (household_id, user_id) select household_id, auth.uid() from ids where user_id <> auth.uid() $q$, 'cannot join another household');

set test.uid = '00000000-0000-0000-0000-00000000000a';
select expect((select name from accounts where id = '10000000-0000-0000-0000-000000000001') = 'A' and (select count(*) from transactions) = 1, 'owner data untouched');
reset role;
set role anon;
select expect_fail('select * from transactions', 'signed-out visitors have no access');

-- Phase 2
reset role; set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000a';
insert into funds (id, household_id, kind, name, target_amount, account_id)
  select '30000000-0000-0000-0000-000000000001', household_id, 'goal', 'G', 1000, '10000000-0000-0000-0000-000000000001' from ids where user_id = auth.uid();
insert into fund_entries (household_id, fund_id, amount, date)
  select household_id, '30000000-0000-0000-0000-000000000001', 500, '2026-12-01' from ids where user_id = auth.uid();
insert into transactions (household_id, type, amount, date, account_id, to_account_id, fund_id)
  select household_id, 'transfer', 5, '2026-12-01', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001' from ids where user_id = auth.uid();
select expect_fail($q$ update transactions set fund_id = '30000000-0000-0000-0000-000000000001', type = 'income', to_account_id = null where type = 'transfer' $q$, 'income cannot be tied to a fund');
set test.uid = '00000000-0000-0000-0000-00000000000b';
select expect((select count(*) from funds) + (select count(*) from fund_entries) = 0, 'other user sees no funds');
select expect_fail($q$ insert into fund_entries (household_id, fund_id, amount, date)
  select household_id, '30000000-0000-0000-0000-000000000001', 1, '2026-12-01' from ids where user_id = auth.uid() $q$, 'cannot add to another household''s fund');
set test.uid = '00000000-0000-0000-0000-00000000000a';
delete from funds;
select expect((select count(*) from fund_entries) = 0 and (select count(*) from transactions where type = 'transfer' and fund_id is null) = 1, 'deleting a fund keeps the transfer');

-- Phase 3
reset role; set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000a';
select expect_fail($q$ insert into accounts (household_id, name, type) select household_id, 'bad', 'credit' from ids where user_id = auth.uid() $q$, 'a card needs statement and due days');
insert into accounts (id, household_id, name, type, statement_day, due_day, tracked_since)
  select '10000000-0000-0000-0000-000000000003', household_id, 'Card', 'credit', 15, 5, '2026-12-01' from ids where user_id = auth.uid();
insert into transactions (id, household_id, type, amount, date, account_id)
  select '20000000-0000-0000-0000-000000000009', household_id, 'expense', 900, '2026-12-01', '10000000-0000-0000-0000-000000000003' from ids where user_id = auth.uid();
insert into installments (household_id, card_id, transaction_id, total, months, start_date)
  select household_id, '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000009', 900, 3, '2026-12-01' from ids where user_id = auth.uid();
set test.uid = '00000000-0000-0000-0000-00000000000b';
select expect((select count(*) from installments) = 0, 'other user sees no installments');
select expect_fail($q$ insert into installments (household_id, card_id, total, months, start_date)
  select household_id, '10000000-0000-0000-0000-000000000003', 1, 3, '2026-12-01' from ids where user_id = auth.uid() $q$, 'cannot attach to another household''s card');
set test.uid = '00000000-0000-0000-0000-00000000000a';
delete from transactions where id = '20000000-0000-0000-0000-000000000009';
select expect((select count(*) from installments) = 0, 'deleting the purchase removes its installment plan');

-- Phase 5: household sharing
reset role;
insert into auth.users values ('00000000-0000-0000-0000-00000000000c'), ('00000000-0000-0000-0000-00000000000d');
create table public.code (c text); grant all on public.code to authenticated;
set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000a';
insert into code select create_invite();
select expect_fail($q$ select * from household_invites $q$, 'invites cannot be read directly');
select expect_fail($q$ select seed_household('00000000-0000-0000-0000-00000000000a') $q$, 'internal setup function is not callable');
select expect_fail($q$ insert into household_members values (gen_random_uuid(), auth.uid()) $q$, 'membership cannot be written directly');
set test.uid = '00000000-0000-0000-0000-00000000000c';
select expect_fail($q$ select join_household('WRONGCODE000') $q$, 'wrong code refused');
select expect((select count(*) from accounts) = 0, 'before joining, partner sees nothing');
select join_household(lower((select c from code)));
select expect((select count(*) from accounts where name = 'A') = 1 and (select count(*) from households) = 1, 'partner sees the shared household');
select expect((select count(*) from profiles) = 2, 'partners can see each other''s names');
update profiles set display_name = 'Hacked' where id = '00000000-0000-0000-0000-00000000000a';
select expect((select count(*) from profiles where display_name = 'Hacked') = 0, 'cannot rename the partner');
select expect_fail($q$ select create_invite() $q$, 'member cannot invite');
select expect_fail($q$ select end_membership('00000000-0000-0000-0000-00000000000a') $q$, 'member cannot remove the owner');
set test.uid = '00000000-0000-0000-0000-00000000000d';
select expect_fail(format('select join_household(%L)', (select c from code)), 'a used code cannot be reused');
select expect_fail($q$ select end_membership('00000000-0000-0000-0000-00000000000c') $q$, 'stranger cannot remove a member');
set test.uid = '00000000-0000-0000-0000-00000000000a';
select expect_fail($q$ select create_invite() $q$, 'no third person');
set test.uid = '00000000-0000-0000-0000-00000000000b';
reset role;
insert into accounts (household_id, name, type) select household_id, 'Bs', 'cash' from household_members where user_id = '00000000-0000-0000-0000-00000000000b';
set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000d';
insert into code select 'D';
reset role; delete from household_invites;
insert into household_invites select 'TESTCODE', household_id, now() + interval '1 hour' from household_members where user_id = '00000000-0000-0000-0000-00000000000d';
set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000b';
select expect_fail($q$ select join_household('TESTCODE') $q$, 'someone with records cannot lose them by joining');
set test.uid = '00000000-0000-0000-0000-00000000000c';
select end_membership(auth.uid());
select expect((select count(*) from accounts) = 0 and (select count(*) from categories) = 33, 'leaving gives a fresh household');
set test.uid = '00000000-0000-0000-0000-00000000000a';
select expect((select count(*) from accounts where name = 'A') = 1 and (select count(*) from household_members) = 1, 'records stay with the owner');
reset role; set role anon;
select expect_fail($q$ select join_household('TESTCODE') $q$, 'signed-out visitors cannot join');
reset role;
