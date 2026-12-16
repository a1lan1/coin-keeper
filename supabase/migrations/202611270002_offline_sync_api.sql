-- Authenticated local-first sync API.
-- All writes are exposed through SECURITY DEFINER RPCs with explicit ownership checks.
-- Direct INSERT/UPDATE/DELETE from browser clients remains revoked.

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
  v_item jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_workspace_id is null then raise exception 'Workspace ID is required'; end if;
  if p_base_currency !~ '^[A-Z]{3}$' then raise exception 'Invalid base currency'; end if;
  if jsonb_typeof(coalesce(p_accounts, '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_categories, '[]'::jsonb)) <> 'array' then
    raise exception 'Accounts and categories must be arrays';
  end if;

  insert into public.workspaces(id, owner_id, name, base_currency)
  values (p_workspace_id, auth.uid(), coalesce(nullif(trim(p_name), ''), 'My finances'), p_base_currency)
  on conflict (id) do nothing;

  select owner_id into v_owner_id from public.workspaces where id = p_workspace_id;
  if v_owner_id is distinct from auth.uid() then raise exception 'Workspace belongs to another account'; end if;

  insert into public.workspace_members(workspace_id, user_id, role)
  values (p_workspace_id, auth.uid(), 'owner')
  on conflict (workspace_id, user_id) do nothing;

  -- Insert categories before accounts and transactions so foreign-key references are valid.
  for v_item in select value from jsonb_array_elements(coalesce(p_categories, '[]'::jsonb)) loop
    if v_item->>'kind' not in ('expense', 'income') then raise exception 'Invalid category kind'; end if;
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
    if v_item->>'currency' !~ '^[A-Z]{3}$' then raise exception 'Invalid account currency'; end if;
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

create or replace function public.list_my_workspaces()
returns table(id uuid, name text, base_currency text, created_at timestamptz)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select w.id, w.name, w.base_currency, w.created_at
  from public.workspaces w
  join public.workspace_members wm on wm.workspace_id = w.id
  where wm.user_id = auth.uid()
  order by w.created_at asc;
$$;

create or replace function public.get_workspace_snapshot(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
begin
  if not public.is_workspace_member(p_workspace_id) then raise exception 'Workspace access denied'; end if;

  select jsonb_build_object(
    'workspace', (
      select jsonb_build_object(
        'id', w.id, 'name', w.name, 'baseCurrency', w.base_currency,
        'locale', w.locale, 'createdAt', w.created_at, 'schemaVersion', 1
      ) from public.workspaces w where w.id = p_workspace_id
    ),
    'accounts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'name', a.name, 'type', a.account_type, 'currency', a.currency,
        'openingBalanceMinor', a.opening_balance_minor::text, 'openingDate', a.opening_date,
        'icon', a.icon, 'color', a.color, 'isArchived', a.is_archived,
        'includeInNetWorth', a.include_in_net_worth, 'version', a.version,
        'createdAt', a.created_at, 'updatedAt', a.updated_at
      ) order by a.created_at)
      from public.accounts a where a.workspace_id = p_workspace_id
    ), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'kind', c.kind, 'icon', c.icon, 'color', c.color,
        'parentId', c.parent_id, 'isArchived', c.is_archived, 'sortOrder', c.sort_order
      ) order by c.sort_order)
      from public.categories c where c.workspace_id = p_workspace_id
    ), '[]'::jsonb),
    'transactions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'type', t.transaction_type, 'amountMinor', t.amount_minor::text,
        'currency', t.currency, 'occurredAt', t.occurred_at, 'description', t.description,
        'merchant', t.merchant, 'notes', t.notes, 'correctionOf', t.correction_of,
        'version', t.version, 'createdAt', t.created_at, 'updatedAt', t.updated_at,
        'status', 'posted',
        'legs', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', l.id, 'accountId', l.account_id, 'amountMinor', l.amount_minor::text, 'currency', l.currency
          )) from public.transaction_legs l where l.workspace_id = p_workspace_id and l.transaction_id = t.id
        ), '[]'::jsonb),
        'splits', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', s.id, 'categoryId', s.category_id, 'amountMinor', s.amount_minor::text
          )) from public.transaction_splits s where s.workspace_id = p_workspace_id and s.transaction_id = t.id
        ), '[]'::jsonb)
      ) order by t.occurred_at desc)
      from public.finance_transactions t where t.workspace_id = p_workspace_id
    ), '[]'::jsonb),
    'budgets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.id, 'month', to_char(b.period_month, 'YYYY-MM'), 'currency', b.currency,
        'version', b.version, 'createdAt', b.created_at, 'updatedAt', b.updated_at,
        'allocations', coalesce((
          select jsonb_agg(jsonb_build_object('categoryId', ba.category_id, 'amountMinor', ba.amount_minor::text))
          from public.budget_allocations ba where ba.workspace_id = p_workspace_id and ba.budget_id = b.id
        ), '[]'::jsonb)
      ) order by b.period_month desc)
      from public.budgets b where b.workspace_id = p_workspace_id
    ), '[]'::jsonb),
    'cursor', coalesce((select max(c.cursor)::text from public.workspace_change_log c where c.workspace_id = p_workspace_id), '0')
  ) into v_result;

  return v_result;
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
  v_previous_result jsonb;
  v_version bigint := coalesce((p_payload->>'version')::bigint, 1);
begin
  if not public.is_workspace_member(p_workspace_id) then raise exception 'Workspace access denied'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
  if p_payload->>'currency' !~ '^[A-Z]{3}$' then raise exception 'Invalid currency'; end if;
  if p_payload->>'type' not in ('cash','bank','savings','credit-card','loan','other') then raise exception 'Invalid account type'; end if;
  if length(trim(coalesce(p_payload->>'name',''))) not between 1 and 80 then raise exception 'Invalid account name'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_workspace_id::text || ':' || p_idempotency_key::text, 0));
  select result into v_previous_result from public.sync_idempotency where workspace_id = p_workspace_id and idempotency_key = p_idempotency_key;
  if found then return (v_previous_result->>'account_id')::uuid; end if;

  select version into v_current_version from public.accounts where workspace_id = p_workspace_id and id = v_id for update;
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
  v_month date := ((p_payload->>'month') || '-01')::date;
  v_current_version bigint;
  v_previous_result jsonb;
  v_version bigint := coalesce((p_payload->>'version')::bigint, 1);
  v_item jsonb;
  v_count integer := 0;
begin
  if not public.is_workspace_member(p_workspace_id) then raise exception 'Workspace access denied'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
  if p_payload->>'currency' !~ '^[A-Z]{3}$' then raise exception 'Invalid budget currency'; end if;
  if jsonb_typeof(coalesce(p_payload->'allocations','[]'::jsonb)) <> 'array' then raise exception 'Budget allocations must be an array'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_workspace_id::text || ':' || p_idempotency_key::text, 0));
  select result into v_previous_result from public.sync_idempotency where workspace_id = p_workspace_id and idempotency_key = p_idempotency_key;
  if found then return (v_previous_result->>'budget_id')::uuid; end if;

  select version into v_current_version from public.budgets where workspace_id = p_workspace_id and id = v_id for update;
  if not found then
    if p_expected_version is not null or v_version <> 1 then raise exception 'Budget version conflict'; end if;
    if exists(select 1 from public.budgets where workspace_id = p_workspace_id and period_month = v_month) then
      raise exception 'A budget already exists for this month';
    end if;
    insert into public.budgets(id, workspace_id, period_month, currency, version, created_at, updated_at)
    values (v_id, p_workspace_id, v_month, p_payload->>'currency', 1,
      coalesce((p_payload->>'createdAt')::timestamptz,now()), coalesce((p_payload->>'updatedAt')::timestamptz,now()));
  else
    if p_expected_version is null or v_current_version <> p_expected_version or v_version <> p_expected_version + 1 then
      raise exception 'Budget version conflict';
    end if;
    update public.budgets set period_month = v_month, currency = p_payload->>'currency', version = v_version,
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

create or replace function public.pull_workspace_changes(
  p_workspace_id uuid,
  p_after_cursor bigint default 0,
  p_limit integer default 200
)
returns table(cursor text, aggregate_type text, aggregate_id uuid, aggregate_version bigint, payload jsonb)
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
begin
  if not public.is_workspace_member(p_workspace_id) then raise exception 'Workspace access denied'; end if;
  return query
    select c.cursor::text, c.aggregate_type, c.aggregate_id, c.aggregate_version, c.payload
    from public.workspace_change_log c
    where c.workspace_id = p_workspace_id and c.cursor > greatest(coalesce(p_after_cursor,0),0)
    order by c.cursor
    limit least(greatest(coalesce(p_limit,200),1),500);
end;
$$;

-- Exposed tables are read-only to authenticated clients. Mutation RPCs run with constrained definer rights.
revoke all on all tables in schema public from anon;
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from authenticated;
grant select on public.workspaces, public.workspace_members, public.accounts, public.categories,
  public.finance_transactions, public.transaction_legs, public.transaction_splits, public.budgets,
  public.budget_allocations, public.workspace_change_log to authenticated;

grant execute on function public.link_personal_workspace(uuid,text,text,jsonb,jsonb) to authenticated;
grant execute on function public.list_my_workspaces() to authenticated;
grant execute on function public.get_workspace_snapshot(uuid) to authenticated;
grant execute on function public.upsert_account_atomic(uuid,uuid,bigint,jsonb) to authenticated;
grant execute on function public.upsert_budget_atomic(uuid,uuid,bigint,jsonb) to authenticated;
grant execute on function public.pull_workspace_changes(uuid,bigint,integer) to authenticated;

revoke all on function public.link_personal_workspace(uuid,text,text,jsonb,jsonb) from public, anon;
revoke all on function public.list_my_workspaces() from public, anon;
revoke all on function public.get_workspace_snapshot(uuid) from public, anon;
revoke all on function public.upsert_account_atomic(uuid,uuid,bigint,jsonb) from public, anon;
revoke all on function public.upsert_budget_atomic(uuid,uuid,bigint,jsonb) from public, anon;
revoke all on function public.pull_workspace_changes(uuid,bigint,integer) from public, anon;
