-- VSAS READ-ONLY LIVE SUPABASE SECURITY INVENTORY
-- Run in Supabase SQL Editor using an authorized project administrator.
-- This file contains SELECT statements only. It does not alter schema, data, grants, or policies.
-- Review output securely; do not publish employee records or secrets.

-- 1) Public tables/views and row-level-security state.
select
  n.nspname as schema_name,
  c.relname as object_name,
  case c.relkind when 'r' then 'table' when 'p' then 'partitioned table'
       when 'v' then 'view' when 'm' then 'materialized view' else c.relkind::text end as object_type,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r','p','v','m')
order by object_type, object_name;

-- 2) Every public schema RLS policy and its expressions.
select
  schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- 3) Table/view grants to browser-facing roles.
select
  table_schema, table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon','authenticated')
order by table_name, grantee, privilege_type;

-- 4) Column-level grants to browser-facing roles.
select
  table_schema, table_name, column_name, grantee, privilege_type
from information_schema.column_privileges
where table_schema = 'public'
  and grantee in ('anon','authenticated')
order by table_name, grantee, column_name, privilege_type;

-- 5) Public functions, security-definer flag, and configured search_path.
select
  n.nspname as schema_name,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as arguments,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  pg_get_userbyid(p.proowner) as owner
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
order by p.proname;

-- 6) Function execution grants to browser-facing roles.
select
  routine_schema, routine_name, grantee, privilege_type
from information_schema.routine_privileges
where routine_schema = 'public'
  and grantee in ('anon','authenticated')
order by routine_name, grantee;

-- 7) Storage buckets and public/private flag.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
order by name;

-- 8) Storage RLS policies (especially inspect policies that do not restrict bucket_id).
select
  schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
order by policyname;

-- 9) Workforce tables expected by current js/workforce.js.
-- A missing row means the table is not present in public schema under that exact name.
select
  expected.table_name,
  (to_regclass('public.' || expected.table_name) is not null) as exists_in_public_schema
from (values
  ('vsas_tasks'),
  ('vsas_task_submissions'),
  ('vsas_leave_requests'),
  ('vsas_performance_reviews'),
  ('vsas_helpdesk_tickets'),
  ('vsas_helpdesk_messages')
) as expected(table_name)
order by expected.table_name;

-- 10) Columns and nullability for the workforce tables if they exist.
select table_name, ordinal_position, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in (
    'vsas_tasks','vsas_task_submissions','vsas_leave_requests',
    'vsas_performance_reviews','vsas_helpdesk_tickets','vsas_helpdesk_messages'
  )
order by table_name, ordinal_position;

-- 11) Realtime publication membership for workforce tables.
select schemaname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
  and tablename like 'vsas_%'
order by tablename;

-- 12) Relevant constraints and indexes on workforce tables.
select
  n.nspname as schema_name,
  t.relname as table_name,
  con.conname as constraint_name,
  con.contype as constraint_type,
  pg_get_constraintdef(con.oid) as definition
from pg_constraint con
join pg_class t on t.oid = con.conrelid
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'public'
  and t.relname like 'vsas_%'
order by t.relname, con.conname;

-- 13) Check if the avatar and document buckets are public.
select id, name, public
from storage.buckets
where id in ('avatars','vsas-documents');

-- End of read-only inventory.
