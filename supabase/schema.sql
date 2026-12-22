-- The Living Journal: one table, private per user, optimistic concurrency. Safe to run more than once.
create sequence if not exists public.document_changes;
create table if not exists public.documents (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null check (pg_column_size(data) < 5000000),
  rev integer not null default 1,
  change_seq bigint not null default nextval('public.document_changes'),
  updated_at timestamptz not null default now()
);
create index if not exists documents_user_change on public.documents (user_id, change_seq);
alter table public.documents enable row level security;
alter table public.documents force row level security;
drop policy if exists "own rows: read" on public.documents;
drop policy if exists "own rows: insert" on public.documents;
drop policy if exists "own rows: update" on public.documents;
drop policy if exists "own rows: delete" on public.documents;
create policy "own rows: read"   on public.documents for select to authenticated using ((select auth.uid()) = user_id);
create policy "own rows: insert" on public.documents for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own rows: update" on public.documents for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows: delete" on public.documents for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.documents from anon;
grant select, insert, update, delete on public.documents to authenticated;
revoke all on sequence public.document_changes from anon;
grant usage on sequence public.document_changes to authenticated;

-- Compare-and-set save. Runs as the caller, so the policies above still apply.
create or replace function public.save_document(p_id uuid, p_base_rev integer, p_data jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare r public.documents;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into r from public.documents where id = p_id for update;
  if not found then
    insert into public.documents (id, data) values (p_id, p_data) returning * into r;
    return jsonb_build_object('ok', true, 'rev', r.rev);
  end if;
  if r.rev <> p_base_rev then
    return jsonb_build_object('ok', false, 'rev', r.rev, 'data', r.data);
  end if;
  update public.documents set data = p_data, rev = r.rev + 1, change_seq = nextval('public.document_changes'), updated_at = now()
    where id = p_id returning * into r;
  return jsonb_build_object('ok', true, 'rev', r.rev);
end $$;
revoke all on function public.save_document(uuid, integer, jsonb) from public, anon;
grant execute on function public.save_document(uuid, integer, jsonb) to authenticated;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'documents')
  then alter publication supabase_realtime add table public.documents; end if;
end $$;
