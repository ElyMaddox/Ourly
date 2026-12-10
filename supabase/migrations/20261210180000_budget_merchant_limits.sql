-- Budget limits for one retailer (merchant), alongside overall and per-category limits.
-- merchant holds the normalized key (core merchantKey: trimmed, lowercase);
-- merchant_name is how it's shown.
alter table public.budgets
  add column merchant text check (length(merchant) between 1 and 120),
  add column merchant_name text check (length(merchant_name) between 1 and 120),
  add constraint budgets_category_or_merchant check (category_id is null or merchant is null),
  add constraint budgets_merchant_has_name check ((merchant is null) = (merchant_name is null));

alter table public.budgets drop constraint budgets_user_id_family_id_category_id_key;
alter table public.budgets add constraint budgets_owner_target_key
  unique nulls not distinct (user_id, family_id, category_id, merchant);
