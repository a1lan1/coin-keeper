-- Coin Keeper cloud schema foundation.
-- Direct cloud writes are intentionally restricted to validated RPCs; the client sync layer uses the RPC API.
create extension if not exists pgcrypto;

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  base_currency text not null check (base_currency ~ '^[A-Z]{3}$'),
  locale text not null default 'en-IE',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create or replace function public.is_workspace_member(p_workspace_id uuid)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = p_workspace_id and wm.user_id = auth.uid()
  );
$$;

create or replace function public.create_personal_workspace(p_name text, p_base_currency text default 'EUR')
returns uuid
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_workspace_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_base_currency !~ '^[A-Z]{3}$' then raise exception 'Invalid currency'; end if;
  insert into public.workspaces(owner_id, name, base_currency)
  values (auth.uid(), coalesce(nullif(trim(p_name), ''), 'My finances'), p_base_currency)
  returning id into v_workspace_id;
  insert into public.workspace_members(workspace_id, user_id, role)
  values (v_workspace_id, auth.uid(), 'owner');
  return v_workspace_id;
end;
$$;

create table if not exists public.accounts (
  id uuid primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  account_type text not null check (account_type in ('cash','bank','savings','credit-card','loan','other')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  opening_balance_minor bigint not null default 0,
  opening_date date not null,
  icon text not null default 'wallet',
  color text not null default '#6257e8',
  is_archived boolean not null default false,
  include_in_net_worth boolean not null default true,
  version bigint not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create table if not exists public.categories (
  id uuid not null,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  kind text not null check (kind in ('expense','income')),
  icon text not null default 'circle',
  color text not null default '#9aa3b3',
  parent_id uuid,
  is_archived boolean not null default false,
  sort_order integer not null default 0,
  version bigint not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, id),
  foreign key (workspace_id, parent_id) references public.categories(workspace_id, id) on delete restrict
);

create table if not exists public.finance_transactions (
  id uuid primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  transaction_type text not null check (transaction_type in ('expense','income','transfer','adjustment')),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  occurred_at timestamptz not null,
  description text not null check (length(trim(description)) between 1 and 160),
  merchant text,
  notes text,
  correction_of uuid,
  version bigint not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, correction_of) references public.finance_transactions(workspace_id, id) on delete restrict
);
create index if not exists idx_finance_transactions_workspace_date on public.finance_transactions(workspace_id, occurred_at desc);

create table if not exists public.transaction_legs (
  id uuid primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  transaction_id uuid not null,
  account_id uuid not null,
  amount_minor bigint not null check (amount_minor <> 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  foreign key (workspace_id, transaction_id) references public.finance_transactions(workspace_id, id) on delete cascade,
  foreign key (workspace_id, account_id) references public.accounts(workspace_id, id) on delete restrict
);
create index if not exists idx_transaction_legs_account on public.transaction_legs(workspace_id, account_id);

create table if not exists public.transaction_splits (
  id uuid primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  transaction_id uuid not null,
  category_id uuid not null,
  amount_minor bigint not null check (amount_minor > 0),
  created_at timestamptz not null default now(),
  foreign key (workspace_id, transaction_id) references public.finance_transactions(workspace_id, id) on delete cascade,
  foreign key (workspace_id, category_id) references public.categories(workspace_id, id) on delete restrict
);
create index if not exists idx_transaction_splits_category on public.transaction_splits(workspace_id, category_id);

create table if not exists public.budgets (
  id uuid primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  period_month date not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  version bigint not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, period_month)
);

create table if not exists public.budget_allocations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  budget_id uuid not null,
  category_id uuid not null,
  amount_minor bigint not null check (amount_minor > 0),
  foreign key (workspace_id, budget_id) references public.budgets(workspace_id, id) on delete cascade,
  foreign key (workspace_id, category_id) references public.categories(workspace_id, id) on delete restrict,
  unique (budget_id, category_id)
);

create table if not exists public.sync_idempotency (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  idempotency_key uuid not null,
  aggregate_id uuid not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, idempotency_key)
);

create table if not exists public.workspace_change_log (
  cursor bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  aggregate_type text not null,
  aggregate_id uuid not null,
  aggregate_version bigint not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_workspace_change_log_cursor on public.workspace_change_log(workspace_id, cursor);

-- Atomic server-side transaction creation. The client cannot partially insert a transaction aggregate.
create or replace function public.create_transaction_atomic(p_workspace_id uuid, p_idempotency_key uuid, p_payload jsonb)
returns uuid
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid := (p_payload->>'id')::uuid;
  v_type text := p_payload->>'type';
  v_amount bigint := (p_payload->>'amountMinor')::bigint;
  v_currency text := p_payload->>'currency';
  v_leg jsonb;
  v_split jsonb;
  v_leg_count integer := 0;
  v_split_count integer := 0;
  v_split_total bigint := 0;
  v_leg_total bigint := 0;
  v_first_account uuid;
  v_second_account uuid;
  v_expected_kind text;
  v_account_currency text;
  v_category_kind text;
  v_previous_result jsonb;
begin
  if not public.is_workspace_member(p_workspace_id) then raise exception 'Workspace access denied'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
  -- Serialize all change-log writers within one workspace. IDENTITY values are
  -- allocated before commit, so this row lock must be acquired before a cursor
  -- can be allocated; otherwise concurrent commits could be observed out of order.
  perform 1 from public.workspaces where id = p_workspace_id for update;
  if not found then raise exception 'Workspace does not exist'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_workspace_id::text || ':' || p_idempotency_key::text, 0));
  select result into v_previous_result from public.sync_idempotency where workspace_id = p_workspace_id and idempotency_key = p_idempotency_key;
  if found then return (v_previous_result->>'transaction_id')::uuid; end if;
  if v_type not in ('expense','income','transfer','adjustment') or v_amount <= 0 or v_currency !~ '^[A-Z]{3}$' then
    raise exception 'Invalid transaction header';
  end if;
  if exists(select 1 from public.finance_transactions where id = v_id) then
    raise exception 'Transaction ID is already in use';
  end if;

  insert into public.finance_transactions(id, workspace_id, transaction_type, amount_minor, currency, occurred_at, description, merchant, notes, correction_of)
  values (v_id, p_workspace_id, v_type, v_amount, v_currency,
    (p_payload->>'occurredAt')::timestamptz,
    coalesce(nullif(trim(p_payload->>'description'),''), initcap(v_type)),
    nullif(p_payload->>'merchant',''), nullif(p_payload->>'notes',''), nullif(p_payload->>'correctionOf','')::uuid);

  for v_leg in select value from jsonb_array_elements(coalesce(p_payload->'legs','[]'::jsonb)) loop
    v_leg_count := v_leg_count + 1;
    select currency into v_account_currency from public.accounts
      where id = (v_leg->>'accountId')::uuid and workspace_id = p_workspace_id and not is_archived;
    if not found then raise exception 'Account does not exist or is archived'; end if;
    if v_account_currency <> (v_leg->>'currency') then raise exception 'Account currency mismatch'; end if;
    if v_leg->>'currency' <> v_currency then raise exception 'Transaction currency mismatch'; end if;
    insert into public.transaction_legs(id, workspace_id, transaction_id, account_id, amount_minor, currency)
    values ((v_leg->>'id')::uuid, p_workspace_id, v_id, (v_leg->>'accountId')::uuid, (v_leg->>'amountMinor')::bigint, v_leg->>'currency');
    v_leg_total := v_leg_total + (v_leg->>'amountMinor')::bigint;
    if v_leg_count = 1 then v_first_account := (v_leg->>'accountId')::uuid; else v_second_account := (v_leg->>'accountId')::uuid; end if;
  end loop;

  if v_type in ('expense','income') then
    if v_leg_count <> 1 then raise exception 'Income and expense require one account movement'; end if;
    if (v_type = 'expense' and v_leg_total <> -v_amount) or (v_type = 'income' and v_leg_total <> v_amount) then raise exception 'Invalid account movement sign or amount'; end if;
    v_expected_kind := v_type;
    for v_split in select value from jsonb_array_elements(coalesce(p_payload->'splits','[]'::jsonb)) loop
      v_split_count := v_split_count + 1;
      select kind into v_category_kind from public.categories where id = (v_split->>'categoryId')::uuid and workspace_id = p_workspace_id and not is_archived;
      if not found or v_category_kind <> v_expected_kind then raise exception 'Invalid category for transaction type'; end if;
      insert into public.transaction_splits(id, workspace_id, transaction_id, category_id, amount_minor)
      values ((v_split->>'id')::uuid, p_workspace_id, v_id, (v_split->>'categoryId')::uuid, (v_split->>'amountMinor')::bigint);
      v_split_total := v_split_total + (v_split->>'amountMinor')::bigint;
    end loop;
    if v_split_count = 0 or v_split_total <> v_amount then raise exception 'Category splits must equal the transaction amount'; end if;
  elsif v_type = 'transfer' then
    if v_leg_count <> 2 or v_leg_total <> 0 or v_first_account = v_second_account then raise exception 'Invalid transfer movements'; end if;
    if (p_payload->'legs'->0->>'amountMinor')::bigint <> -v_amount or (p_payload->'legs'->1->>'amountMinor')::bigint <> v_amount then raise exception 'Transfer legs must be ordered as an outgoing and incoming movement matching the header amount'; end if;
    if jsonb_array_length(coalesce(p_payload->'splits','[]'::jsonb)) <> 0 then raise exception 'Transfers cannot have category splits'; end if;
  else
    if v_leg_count <> 1 or v_split_count <> 0 or abs(v_leg_total) <> v_amount then raise exception 'Adjustment requires one matching movement and no category splits'; end if;
    if nullif(trim(p_payload->>'notes'),'') is null then raise exception 'Adjustment reason is required'; end if;
  end if;

  update public.finance_transactions set version = 1 where id = v_id and workspace_id = p_workspace_id;
  insert into public.workspace_change_log(workspace_id, aggregate_type, aggregate_id, aggregate_version, payload)
  values (p_workspace_id, 'transaction', v_id, 1, p_payload);
  insert into public.sync_idempotency(workspace_id, idempotency_key, aggregate_id, result)
  values (p_workspace_id, p_idempotency_key, v_id, jsonb_build_object('transaction_id', v_id));
  return v_id;
end;
$$;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.finance_transactions enable row level security;
alter table public.transaction_legs enable row level security;
alter table public.transaction_splits enable row level security;
alter table public.budgets enable row level security;
alter table public.budget_allocations enable row level security;
alter table public.sync_idempotency enable row level security;
alter table public.workspace_change_log enable row level security;

create policy "workspace members can view workspaces" on public.workspaces for select using (public.is_workspace_member(id));
create policy "workspace owners can update workspaces" on public.workspaces for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "members can view workspace membership" on public.workspace_members for select using (public.is_workspace_member(workspace_id));
create policy "workspace members can read accounts" on public.accounts for select using (public.is_workspace_member(workspace_id));
create policy "workspace members can read categories" on public.categories for select using (public.is_workspace_member(workspace_id));
create policy "workspace members can read transactions" on public.finance_transactions for select using (public.is_workspace_member(workspace_id));
create policy "workspace members can read transaction legs" on public.transaction_legs for select using (public.is_workspace_member(workspace_id));
create policy "workspace members can read transaction splits" on public.transaction_splits for select using (public.is_workspace_member(workspace_id));
create policy "workspace members can read budgets" on public.budgets for select using (public.is_workspace_member(workspace_id));
create policy "workspace members can read allocations" on public.budget_allocations for select using (public.is_workspace_member(workspace_id));
create policy "workspace members can read idempotency" on public.sync_idempotency for select using (public.is_workspace_member(workspace_id));
create policy "workspace members can read change log" on public.workspace_change_log for select using (public.is_workspace_member(workspace_id));

revoke all on function public.is_workspace_member(uuid) from public;
revoke all on function public.create_personal_workspace(text, text) from public;
revoke all on function public.create_transaction_atomic(uuid, uuid, jsonb) from public;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.create_personal_workspace(text, text) to authenticated;
grant execute on function public.create_transaction_atomic(uuid, uuid, jsonb) to authenticated;
