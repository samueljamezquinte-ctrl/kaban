#!/bin/sh
# Developer check: runs the migration and security tests on a throwaway local database.
set -e
createdb kaban_test
for f in supabase/tests/stub_supabase.sql supabase/migrations/0001_init.sql supabase/migrations/0002_planning.sql supabase/migrations/0003_cards.sql supabase/migrations/0004_household.sql supabase/tests/rls_test.sql; do
  psql -q -v ON_ERROR_STOP=1 -d kaban_test -f "$f"
done
dropdb kaban_test
