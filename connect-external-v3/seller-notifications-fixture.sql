-- Synthetic existing CRM notification table subset, not production schema replacement.
create table public.notification_preferences(user_id uuid primary key,in_app_enabled boolean not null default true);
create table public.notification_events(id uuid primary key default gen_random_uuid(),user_id uuid not null,event_type text not null,source_type text not null,source_id text not null,occurrence_key text not null,title text not null,body text,priority text,href text,metadata jsonb,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),read_at timestamptz,dismissed_at timestamptz,resolved_at timestamptz,unique(user_id,occurrence_key));
alter table public.notification_events enable row level security;
insert into public.notification_preferences values('40000000-0000-4000-8000-000000000001',true),('40000000-0000-4000-8000-000000000002',true);
\ir seller-notifications-rehearsal.sql
