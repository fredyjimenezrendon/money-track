-- Money Track schema: raw inbound bank emails + recorded expenses.
-- Single-owner app; every row carries user_id and RLS restricts access to it.

-- ─── Tables ──────────────────────────────────────────────────────────────────

create table public.inbound_emails (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  gmail_message_id text not null unique,
  from_address     text not null default '',
  subject          text not null default '',
  body             text not null,
  received_at      timestamptz not null,
  status           text not null check (status in ('parsed', 'unparsed', 'ignored')),
  parse_error      text,
  created_at       timestamptz not null default now()
);

create index inbound_emails_user_status_idx
  on public.inbound_emails (user_id, status, received_at desc);

create table public.expenses (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  occurred_at      timestamptz not null,
  amount           numeric(14, 2) not null check (amount > 0),
  currency         text not null default 'COP' check (currency ~ '^[A-Z]{3}$'),
  merchant         text not null check (char_length(merchant) between 1 and 200),
  card_type        text check (char_length(card_type) <= 20),
  card_last4       text check (card_last4 ~ '^\d{4}$'),
  note             text check (char_length(note) <= 1000),
  source           text not null default 'manual' check (source in ('email', 'manual')),
  inbound_email_id uuid unique references public.inbound_emails (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index expenses_user_occurred_idx on public.expenses (user_id, occurred_at desc);

create function public.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger expenses_set_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

-- ─── Privileges ──────────────────────────────────────────────────────────────
-- Nothing for anon. Logged-in user: full CRUD on expenses, read + status-only
-- update on inbound emails (raw emails are written only by the ingest endpoint).

revoke all on public.inbound_emails, public.expenses from anon, authenticated;
grant select, insert, update, delete on public.expenses to authenticated;
grant select on public.inbound_emails to authenticated;
grant update (status) on public.inbound_emails to authenticated;
grant all on public.inbound_emails, public.expenses to service_role;

-- ─── Row Level Security ──────────────────────────────────────────────────────

alter table public.inbound_emails enable row level security;
alter table public.expenses enable row level security;

create policy "expenses: owner select" on public.expenses
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "expenses: owner insert" on public.expenses
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "expenses: owner update" on public.expenses
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "expenses: owner delete" on public.expenses
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "inbound: owner select" on public.inbound_emails
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "inbound: owner update" on public.inbound_emails
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Require a second factor (TOTP) for every data access by a logged-in user.
create policy "expenses: require mfa" on public.expenses
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');
create policy "inbound: require mfa" on public.inbound_emails
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

-- ─── Ingest (called only by the server with the secret key) ─────────────────
-- Stores the raw email and, when parsed, the expense — in one transaction.
-- Re-sending the same Gmail message is a no-op ("duplicate").

create function public.ingest_email(
  p_user_id        uuid,
  p_message_id     text,
  p_from           text,
  p_subject        text,
  p_body           text,
  p_received_at    timestamptz,
  p_status         text,
  p_parse_error    text default null,
  p_occurred_at    timestamptz default null,
  p_amount         numeric default null,
  p_currency       text default null,
  p_merchant       text default null,
  p_card_type      text default null,
  p_card_last4     text default null
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_email_id   uuid;
  v_expense_id uuid;
begin
  insert into public.inbound_emails
    (user_id, gmail_message_id, from_address, subject, body, received_at, status, parse_error)
  values
    (p_user_id, p_message_id, coalesce(p_from, ''), coalesce(p_subject, ''), p_body, p_received_at, p_status, p_parse_error)
  on conflict (gmail_message_id) do nothing
  returning id into v_email_id;

  if v_email_id is null then
    return jsonb_build_object('status', 'duplicate');
  end if;

  if p_status = 'parsed' then
    insert into public.expenses
      (user_id, occurred_at, amount, currency, merchant, card_type, card_last4, source, inbound_email_id)
    values
      (p_user_id, p_occurred_at, p_amount, p_currency, p_merchant, p_card_type, p_card_last4, 'email', v_email_id)
    returning id into v_expense_id;
    return jsonb_build_object('status', 'created', 'expense_id', v_expense_id);
  end if;

  return jsonb_build_object('status', 'stored', 'email_status', p_status);
end;
$$;

revoke all on function public.ingest_email from public, anon, authenticated;
grant execute on function public.ingest_email to service_role;

-- Cheap query for the daily keep-alive ping.
create function public.health_check() returns boolean
language sql
stable
set search_path = ''
as $$ select true $$;

revoke all on function public.health_check from public, anon, authenticated;
grant execute on function public.health_check to service_role;
