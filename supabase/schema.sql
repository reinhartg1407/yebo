-- YEBO database: run this once in Supabase (SQL Editor > New query > paste > Run).
-- It creates the tables for accounts, settings, minutes used, payments, contact messages and feedback,
-- and the safety rules (Row Level Security) so each person can only see their own data.

-- 1. Profiles: one row per account, shared by the website, the web app and later the desktop and phone apps.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  email text not null default '',
  plan text not null default 'free' check (plan in ('free', 'pro', 'team')),
  period text check (period in ('monthly', 'yearly')),
  renews_at timestamptz,
  cancelled boolean not null default false,
  paystack_customer_code text,
  paystack_subscription_code text,
  paystack_email_token text,
  languages text[] not null default '{}',          -- "My languages": up to 5 codes, most used first
  shortcut jsonb not null default '{"ctrl":true,"alt":false,"shift":true,"meta":false,"code":"Space","mode":"toggle"}',
  notify_mobile boolean not null default false,     -- "Tell me when the phone apps are out"
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Read own profile" on public.profiles;
create policy "Read own profile" on public.profiles for select using (auth.uid() = id);

drop policy if exists "Update own settings" on public.profiles;
create policy "Update own settings" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- People may only change their own settings columns, never their plan.
-- The plan is changed only by the server after Paystack confirms a payment.
revoke update on public.profiles from authenticated, anon;
grant update (name, languages, shortcut, notify_mobile) on public.profiles to authenticated;

-- Make a profile automatically when someone creates an account.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''), coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Usage: seconds of dictation per person per month (for the 9 free minutes).
create table if not exists public.usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  month text not null,                -- for example '2026-12'
  seconds numeric not null default 0,
  primary key (user_id, month)
);
alter table public.usage enable row level security;
drop policy if exists "Read own usage" on public.usage;
create policy "Read own usage" on public.usage for select using (auth.uid() = user_id);

-- Only the server adds minutes (it uses the secret service key).
create or replace function public.add_usage(p_user uuid, p_month text, p_seconds numeric)
returns numeric language sql security definer set search_path = public as $$
  insert into public.usage (user_id, month, seconds) values (p_user, p_month, p_seconds)
  on conflict (user_id, month) do update set seconds = public.usage.seconds + excluded.seconds
  returning seconds;
$$;
revoke execute on function public.add_usage(uuid, text, numeric) from public, anon, authenticated;
grant execute on function public.add_usage(uuid, text, numeric) to service_role;

-- 3. Payments: a receipt line for each successful Paystack payment.
create table if not exists public.payments (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  reference text not null unique,
  description text not null default '',
  amount_cents integer not null,
  currency text not null default 'ZAR',
  paid_at timestamptz not null default now()
);
alter table public.payments enable row level security;
drop policy if exists "Read own payments" on public.payments;
create policy "Read own payments" on public.payments for select using (auth.uid() = user_id);

-- 4. Contact messages and feedback: anyone may send, only the team can read (in the Supabase dashboard).
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null default auth.uid(),
  name text not null check (char_length(name) between 1 and 200),
  email text not null check (char_length(email) between 3 and 320),
  topic text not null default '' check (char_length(topic) <= 100),
  message text not null check (char_length(message) between 1 and 5000),
  created_at timestamptz not null default now()
);
alter table public.messages enable row level security;
drop policy if exists "Anyone can send a message" on public.messages;
create policy "Anyone can send a message" on public.messages for insert with check (user_id is null or user_id = auth.uid());

create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null default auth.uid(),
  rating smallint not null check (rating between 1 and 5),
  kind text not null default '' check (char_length(kind) <= 100),
  language text not null default '' check (char_length(language) <= 100),
  message text not null check (char_length(message) between 1 and 5000),
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;
drop policy if exists "Anyone can send feedback" on public.feedback;
create policy "Anyone can send feedback" on public.feedback for insert with check (user_id is null or user_id = auth.uid());
drop policy if exists "Read own feedback" on public.feedback;
create policy "Read own feedback" on public.feedback for select using (auth.uid() = user_id);
