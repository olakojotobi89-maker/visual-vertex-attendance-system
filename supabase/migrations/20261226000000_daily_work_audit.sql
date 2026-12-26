-- VSAS Daily Work Audit & Evidence Submission
-- Apply after the existing VSAS attendance/security migrations.
-- Does not rename or replace existing attendance columns or policies.

create table if not exists public.daily_work_audits (
  id uuid primary key default gen_random_uuid(),
  attendance_id uuid not null unique references public.attendance(id) on delete cascade,
  staff_id uuid not null references public.profiles(id) on delete cascade,
  work_date date not null,
  department_snapshot text,
  position_snapshot text,
  activity_items jsonb not null,
  daily_summary text not null,
  projects_worked_on text,
  tasks_completed text,
  ongoing_work text,
  blockers text,
  next_steps text,
  evidence_paths text[] not null,
  status text not null default 'submitted' check (status in ('submitted')),
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint dwa_activity_array check (jsonb_typeof(activity_items) = 'array' and jsonb_array_length(activity_items) between 1 and 15),
  constraint dwa_summary_length check (char_length(trim(daily_summary)) >= 20),
  constraint dwa_evidence_count check (cardinality(evidence_paths) between 1 and 8)
);

alter table public.daily_work_audits
  add column if not exists projects_worked_on text,
  add column if not exists tasks_completed text;

create index if not exists daily_work_audits_staff_date_idx on public.daily_work_audits(staff_id, work_date desc);
create index if not exists daily_work_audits_date_idx on public.daily_work_audits(work_date desc);

alter table public.daily_work_audits enable row level security;
revoke all on public.daily_work_audits from anon;
revoke insert, update, delete on public.daily_work_audits from authenticated;
grant select, insert on public.daily_work_audits to authenticated;

drop policy if exists "DWA staff insert own audit" on public.daily_work_audits;
create policy "DWA staff insert own audit"
on public.daily_work_audits for insert to authenticated
with check (
  staff_id = auth.uid()
  and exists (
    select 1 from public.attendance a
    where a.id = attendance_id and a.staff_id = auth.uid()
      and a.work_date = daily_work_audits.work_date and a.check_in is not null and a.check_out is null
  )
);

drop policy if exists "DWA staff and managers read permitted audits" on public.daily_work_audits;
create policy "DWA staff and managers read permitted audits"
on public.daily_work_audits for select to authenticated
using (staff_id = auth.uid() or public.is_staff_manager());

-- Private evidence bucket. Evidence is not publicly accessible.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vsas-work-evidence', 'vsas-work-evidence', false, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = 8388608,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "DWA staff upload own evidence" on storage.objects;
create policy "DWA staff upload own evidence"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'vsas-work-evidence'
  and (storage.foldername(name))[1] = auth.uid()::text
  and name ~ '^[0-9a-fA-F-]{36}/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9a-fA-F-]{36}\.(jpg|png|webp)$'
);

drop policy if exists "DWA staff and managers read evidence" on storage.objects;
create policy "DWA staff and managers read evidence"
on storage.objects for select to authenticated
using (
  bucket_id = 'vsas-work-evidence'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.is_staff_manager()
  )
);

-- No update/delete policy is created for this bucket, so browser users cannot
-- rewrite or delete evidence. Existing storage permissions for other VSAS buckets remain untouched.

-- Database-level enforcement: even a direct REST request cannot check out without
-- a submitted audit and evidence objects that actually exist in the private bucket.
create or replace function public.enforce_daily_work_audit_before_checkout()
returns trigger
language plpgsql
security definer
set search_path = public, storage
as $$
declare
  audit_row public.daily_work_audits%rowtype;
  found_evidence integer;
begin
  if old.check_out is null and new.check_out is not null then
    select * into audit_row
    from public.daily_work_audits
    where attendance_id = old.id and staff_id = old.staff_id and work_date = old.work_date
      and status = 'submitted';

    if not found then
      raise exception 'Daily work audit and evidence are required before checkout.' using errcode = '23514';
    end if;

    select count(*) into found_evidence
    from storage.objects o
    where o.bucket_id = 'vsas-work-evidence'
      and o.name = any(audit_row.evidence_paths)
      and split_part(o.name, '/', 1) = old.staff_id::text;

    if found_evidence < 1 or found_evidence <> cardinality(audit_row.evidence_paths) then
      raise exception 'One or more submitted evidence files could not be verified.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_daily_work_audit_before_checkout() from public, anon, authenticated;
drop trigger if exists trg_enforce_daily_work_audit_before_checkout on public.attendance;
create trigger trg_enforce_daily_work_audit_before_checkout
before update of check_out on public.attendance
for each row execute function public.enforce_daily_work_audit_before_checkout();

comment on table public.daily_work_audits is 'Append-only daily work reports and evidence required before VSAS attendance checkout.';


-- Management dashboard access for the executive roles used by Visual Vertex.
-- Existing role values remain valid; COO/CBO are added explicitly so they can
-- use the management dashboard and review audits under the same manager policy.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (lower(role) in ('admin', 'hr', 'manager', 'ceo', 'coo', 'cbo', 'staff', 'intern'));

create or replace function public.is_staff_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and lower(p.role) in ('admin', 'hr', 'manager', 'ceo', 'coo', 'cbo')
  );
$$;

revoke all on function public.is_staff_manager() from public;
grant execute on function public.is_staff_manager() to authenticated;
