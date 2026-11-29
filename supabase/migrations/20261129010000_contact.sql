-- Contact form messages. Written only by the server after spam checks; never readable by clients.
create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  email text not null check (char_length(email) between 3 and 254 and email like '%_@_%'),
  topic text not null check (topic in ('general', 'bug', 'feedback', 'account')),
  message text not null check (char_length(message) between 10 and 4000),
  may_quote boolean not null default false,
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index contact_messages_created_idx on public.contact_messages (created_at desc);

alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from anon, authenticated;
grant all on public.contact_messages to service_role;

create or replace function public.submit_contact(
  p_name text, p_email text, p_topic text, p_message text, p_may_quote boolean, p_user uuid
) returns uuid
language sql security definer set search_path = '' as $$
  insert into public.contact_messages (name, email, topic, message, may_quote, user_id)
  values (p_name, p_email, p_topic, p_message, p_may_quote, p_user)
  returning id;
$$;

revoke execute on function public.submit_contact(text, text, text, text, boolean, uuid) from public, anon, authenticated;
grant execute on function public.submit_contact(text, text, text, text, boolean, uuid) to service_role;
