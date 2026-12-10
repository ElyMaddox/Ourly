#!/usr/bin/env bash
# One-time fix: make the live database's migration history match the files in
# supabase/migrations, so `supabase db push` works again.
#
# The schema itself is already up to date. Some changes were applied straight
# to the database (14 history rows with other version numbers) and five were
# applied without a history row at all, so `db push` would try to re-run every
# file and stop on tables that already exist.
#
# Run from the repo root after `supabase link --project-ref <ref>`. It only
# changes supabase_migrations.schema_migrations, never your tables or data.
set -euo pipefail

# The history rows the database has now, none of which match a file here.
supabase migration repair --status reverted \
  20261209044116 20261209044442 20261209051304 20261209064337 20261209064436 \
  20261210043733 20261210051856 20261210052906 20261210162503 20261210163750 \
  20261210172643 20261210173243 20261210173248 \
  20261210204207

# Every file up to auto reminders is already live. The two after it
# (encrypt_plaid_tokens and lock_item_owner) are left for `db push`.
supabase migration repair --status applied \
  20261209000001 20261209000002 20261209000003 20261209064300 20261209064500 \
  20261209190000 20261209220000 20261210050000 20261210060000 20261210060100 \
  20261210061000 20261210070000 20261210170000 20261210180000 20261210190000 \
  20261210190050 20261210190100 20261210200000 20261210210000

supabase migration list
