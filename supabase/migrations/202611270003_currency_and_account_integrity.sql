-- Additional server-side guardrails for the currency subset supported by this application.
-- This migration is additive and safe to apply after 001 and 002.

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'workspaces_supported_base_currency' and conrelid = 'public.workspaces'::regclass) then
    alter table public.workspaces
      add constraint workspaces_supported_base_currency
      check (base_currency in ('EUR','USD','GBP','JPY','CHF','CAD','AUD'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'accounts_supported_currency' and conrelid = 'public.accounts'::regclass) then
    alter table public.accounts
      add constraint accounts_supported_currency
      check (currency in ('EUR','USD','GBP','JPY','CHF','CAD','AUD'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'finance_transactions_supported_currency' and conrelid = 'public.finance_transactions'::regclass) then
    alter table public.finance_transactions
      add constraint finance_transactions_supported_currency
      check (currency in ('EUR','USD','GBP','JPY','CHF','CAD','AUD'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'transaction_legs_supported_currency' and conrelid = 'public.transaction_legs'::regclass) then
    alter table public.transaction_legs
      add constraint transaction_legs_supported_currency
      check (currency in ('EUR','USD','GBP','JPY','CHF','CAD','AUD'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'budgets_supported_currency' and conrelid = 'public.budgets'::regclass) then
    alter table public.budgets
      add constraint budgets_supported_currency
      check (currency in ('EUR','USD','GBP','JPY','CHF','CAD','AUD'));
  end if;
end;
$$;

create or replace function public.link_personal_workspace(
  p_workspace_id uuid,
  p_name text,
  p_base_currency text,
  p_accounts jsonb,
  p_categories jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner_id uuid;
  v_existing_currency text;
  v_item jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_workspace_id is null then raise exception 'Workspace ID is required'; end if;
  if p_base_currency not in ('EUR','USD','GBP','JPY','CHF','CAD','AUD') then raise exception 'Unsupported base currency'; end if;
  if jsonb_typeof(coalesce(p_accounts, '[]'::jsonb)) <> 'array'
    or jsonb_typeof(coalesce(p_categories, '[]'::jsonb)) <> 'array' then
    raise exception 'Accounts and categories must be arrays';
  end if;
  if jsonb_array_length(coalesce(p_accounts, '[]'::jsonb)) = 0 then raise exception 'At least one account is required'; end if;

  insert into public.workspaces(id, owner_id, name, base_currency)
  values (p_workspace_id, auth.uid(), coalesce(nullif(trim(p_name), ''), 'My finances'), p_base_currency)
  on conflict (id) do nothing;

  select owner_id, base_currency into v_owner_id, v_existing_currency from public.workspaces where id = p_workspace_id;
  if v_owner_id is distinct from auth.uid() then raise exception 'Workspace belongs to another account'; end if;
  if v_existing_currency is distinct from p_base_currency then raise exception 'Workspace base currency does not match the existing cloud workspace'; end if;

  insert into public.workspace_members(workspace_id, user_id, role)
  values (p_workspace_id, auth.uid(), 'owner')
  on conflict (workspace_id, user_id) do nothing;

  for v_item in select value from jsonb_array_elements(coalesce(p_categories, '[]'::jsonb)) loop
    if v_item->>'kind' not in ('expense', 'income') then raise exception 'Invalid category kind'; end if;
    if length(trim(coalesce(v_item->>'name', ''))) not between 1 and 60 then raise exception 'Invalid category name'; end if;
    insert into public.categories(workspace_id, id, name, kind, icon, color, parent_id, is_archived, sort_order)
    values (
      p_workspace_id, (v_item->>'id')::uuid, trim(v_item->>'name'), v_item->>'kind',
      coalesce(v_item->>'icon', 'circle'), coalesce(v_item->>'color', '#9aa3b3'), null,
      coalesce((v_item->>'isArchived')::boolean, false), coalesce((v_item->>'sortOrder')::integer, 0)
    ) on conflict (workspace_id, id) do nothing;
  end loop;

  for v_item in select value from jsonb_array_elements(coalesce(p_categories, '[]'::jsonb)) loop
    if nullif(v_item->>'parentId', '') is not null then
      update public.categories set parent_id = (v_item->>'parentId')::uuid
      where workspace_id = p_workspace_id and id = (v_item->>'id')::uuid;
    end if;
  end loop;

  for v_item in select value from jsonb_array_elements(coalesce(p_accounts, '[]'::jsonb)) loop
    if v_item->>'currency' not in ('EUR','USD','GBP','JPY','CHF','CAD','AUD') then raise exception 'Unsupported account currency'; end if;
    if v_item->>'type' not in ('cash','bank','savings','credit-card','loan','other') then raise exception 'Invalid account type'; end if;
    if length(trim(coalesce(v_item->>'name', ''))) not between 1 and 80 then raise exception 'Invalid account name'; end if;
    insert into public.accounts(
      id, workspace_id, name, account_type, currency, opening_balance_minor, opening_date,
      icon, color, is_archived, include_in_net_worth, version, created_at, updated_at
    ) values (
      (v_item->>'id')::uuid, p_workspace_id, trim(v_item->>'name'), v_item->>'type', v_item->>'currency',
      (v_item->>'openingBalanceMinor')::bigint, (v_item->>'openingDate')::date,
      coalesce(v_item->>'icon', 'wallet'), coalesce(v_item->>'color', '#6257e8'),
      coalesce((v_item->>'isArchived')::boolean, false), coalesce((v_item->>'includeInNetWorth')::boolean, true),
      coalesce((v_item->>'version')::bigint, 1), coalesce((v_item->>'createdAt')::timestamptz, now()),
      coalesce((v_item->>'updatedAt')::timestamptz, now())
    ) on conflict (workspace_id, id) do nothing;
  end loop;

  return p_workspace_id;
end;
$$;

create or replace function public.upsert_account_atomic(
  p_workspace_id uuid,
  p_idempotency_key uuid,
  p_expected_version bigint,
  p_payload jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid := (p_payload->>'id')::uuid;
  v_current_version bigint;
  v_current_currency text;
  v_current_type text;
  v_current_opening_balance bigint;
  v_current_opening_date date;
  v_previous_result jsonb;
  v_version bigint := coalesce((p_payload->>'version')::bigint, 1);
begin
  if not public.is_workspace_member(p_workspace_id) then raise exception 'Workspace access denied'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
  -- Keep cursor assignment ordered by transaction commit within this workspace.
  perform 1 from public.workspaces where id = p_workspace_id for update;
  if not found then raise exception 'Workspace does not exist'; end if;
  if p_payload->>'currency' not in ('EUR','USD','GBP','JPY','CHF','CAD','AUD') then raise exception 'Unsupported account currency'; end if;
  if p_payload->>'type' not in ('cash','bank','savings','credit-card','loan','other') then raise exception 'Invalid account type'; end if;
  if length(trim(coalesce(p_payload->>'name',''))) not between 1 and 80 then raise exception 'Invalid account name'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_workspace_id::text || ':' || p_idempotency_key::text, 0));
  select result into v_previous_result from public.sync_idempotency
  where workspace_id = p_workspace_id and idempotency_key = p_idempotency_key;
  if found then return (v_previous_result->>'account_id')::uuid; end if;

  select version, currency, account_type, opening_balance_minor, opening_date
    into v_current_version, v_current_currency, v_current_type, v_current_opening_balance, v_current_opening_date
  from public.accounts where workspace_id = p_workspace_id and id = v_id for update;
  if not found then
    if p_expected_version is not null or v_version <> 1 then raise exception 'Account version conflict'; end if;
    insert into public.accounts(
      id, workspace_id, name, account_type, currency, opening_balance_minor, opening_date,
      icon, color, is_archived, include_in_net_worth, version, created_at, updated_at
    ) values (
      v_id, p_workspace_id, trim(p_payload->>'name'), p_payload->>'type', p_payload->>'currency',
      (p_payload->>'openingBalanceMinor')::bigint, (p_payload->>'openingDate')::date,
      coalesce(p_payload->>'icon','wallet'), coalesce(p_payload->>'color','#6257e8'),
      coalesce((p_payload->>'isArchived')::boolean,false), coalesce((p_payload->>'includeInNetWorth')::boolean,true),
      1, coalesce((p_payload->>'createdAt')::timestamptz,now()), coalesce((p_payload->>'updatedAt')::timestamptz,now())
    );
  else
    if p_expected_version is null or v_current_version <> p_expected_version or v_version <> p_expected_version + 1 then
      raise exception 'Account version conflict';
    end if;
    if exists (
      select 1 from public.transaction_legs where workspace_id = p_workspace_id and account_id = v_id
    ) and (
      v_current_currency is distinct from p_payload->>'currency'
      or v_current_type is distinct from p_payload->>'type'
      or v_current_opening_balance is distinct from (p_payload->>'openingBalanceMinor')::bigint
      or v_current_opening_date is distinct from (p_payload->>'openingDate')::date
    ) then
      raise exception 'Account currency, type and opening balance cannot be changed after ledger entries exist; record an adjustment instead';
    end if;
    update public.accounts set
      name = trim(p_payload->>'name'), account_type = p_payload->>'type', currency = p_payload->>'currency',
      opening_balance_minor = (p_payload->>'openingBalanceMinor')::bigint, opening_date = (p_payload->>'openingDate')::date,
      icon = coalesce(p_payload->>'icon','wallet'), color = coalesce(p_payload->>'color','#6257e8'),
      is_archived = coalesce((p_payload->>'isArchived')::boolean,false),
      include_in_net_worth = coalesce((p_payload->>'includeInNetWorth')::boolean,true),
      version = v_version, updated_at = coalesce((p_payload->>'updatedAt')::timestamptz,now())
    where workspace_id = p_workspace_id and id = v_id;
  end if;

  insert into public.workspace_change_log(workspace_id, aggregate_type, aggregate_id, aggregate_version, payload)
  values (p_workspace_id, 'account', v_id, v_version, p_payload);
  insert into public.sync_idempotency(workspace_id, idempotency_key, aggregate_id, result)
  values (p_workspace_id, p_idempotency_key, v_id, jsonb_build_object('account_id',v_id));
  return v_id;
end;
$$;

create or replace function public.upsert_budget_atomic(
  p_workspace_id uuid,
  p_idempotency_key uuid,
  p_expected_version bigint,
  p_payload jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid := (p_payload->>'id')::uuid;
  v_month date;
  v_base_currency text;
  v_current_version bigint;
  v_previous_result jsonb;
  v_version bigint := coalesce((p_payload->>'version')::bigint, 1);
  v_item jsonb;
  v_count integer := 0;
begin
  if not public.is_workspace_member(p_workspace_id) then raise exception 'Workspace access denied'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
  -- Use the same per-workspace lock as transaction and account writes so the
  -- change-log cursor remains safe to advance after a committed page is read.
  perform 1 from public.workspaces where id = p_workspace_id for update;
  if not found then raise exception 'Workspace does not exist'; end if;
  if coalesce(p_payload->>'month', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'Invalid budget month'; end if;
  v_month := ((p_payload->>'month') || '-01')::date;
  select base_currency into v_base_currency from public.workspaces where id = p_workspace_id;
  if p_payload->>'currency' <> v_base_currency then raise exception 'Budget currency must match workspace base currency'; end if;
  if jsonb_typeof(coalesce(p_payload->'allocations','[]'::jsonb)) <> 'array' then raise exception 'Budget allocations must be an array'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_workspace_id::text || ':' || p_idempotency_key::text, 0));
  select result into v_previous_result from public.sync_idempotency
  where workspace_id = p_workspace_id and idempotency_key = p_idempotency_key;
  if found then return (v_previous_result->>'budget_id')::uuid; end if;

  select version into v_current_version from public.budgets where workspace_id = p_workspace_id and id = v_id for update;
  if not found then
    -- A restored local backup may carry a version greater than one. A null
    -- expected version means this aggregate is being created on this server.
    if p_expected_version is not null or v_version < 1 then raise exception 'Budget version conflict'; end if;
    if exists(select 1 from public.budgets where workspace_id = p_workspace_id and period_month = v_month) then
      raise exception 'A budget already exists for this month';
    end if;
    insert into public.budgets(id, workspace_id, period_month, currency, version, created_at, updated_at)
    values (v_id, p_workspace_id, v_month, v_base_currency, v_version,
      coalesce((p_payload->>'createdAt')::timestamptz,now()), coalesce((p_payload->>'updatedAt')::timestamptz,now()));
  else
    if p_expected_version is null or v_current_version <> p_expected_version or v_version <> p_expected_version + 1 then
      raise exception 'Budget version conflict';
    end if;
    update public.budgets set period_month = v_month, currency = v_base_currency, version = v_version,
      updated_at = coalesce((p_payload->>'updatedAt')::timestamptz,now())
    where workspace_id = p_workspace_id and id = v_id;
    delete from public.budget_allocations where workspace_id = p_workspace_id and budget_id = v_id;
  end if;

  for v_item in select value from jsonb_array_elements(coalesce(p_payload->'allocations','[]'::jsonb)) loop
    if (v_item->>'amountMinor')::bigint <= 0 then raise exception 'Budget allocation must be positive'; end if;
    if not exists(select 1 from public.categories where workspace_id = p_workspace_id and id = (v_item->>'categoryId')::uuid and kind = 'expense' and not is_archived) then
      raise exception 'Invalid budget category';
    end if;
    insert into public.budget_allocations(workspace_id, budget_id, category_id, amount_minor)
    values (p_workspace_id, v_id, (v_item->>'categoryId')::uuid, (v_item->>'amountMinor')::bigint);
    v_count := v_count + 1;
  end loop;
  if v_count = 0 then raise exception 'At least one budget allocation is required'; end if;

  insert into public.workspace_change_log(workspace_id, aggregate_type, aggregate_id, aggregate_version, payload)
  values (p_workspace_id, 'budget', v_id, v_version, p_payload);
  insert into public.sync_idempotency(workspace_id, idempotency_key, aggregate_id, result)
  values (p_workspace_id, p_idempotency_key, v_id, jsonb_build_object('budget_id',v_id));
  return v_id;
end;
$$;
