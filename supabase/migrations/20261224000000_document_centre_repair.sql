-- VSAS Document Centre repair
-- Additive and repeatable: reuses the existing production tables and bucket.
-- Existing production types:
--   profiles.department_id         bigint
--   departments.id                 bigint
--   company_documents.department_id bigint

alter table public.company_documents
  add column if not exists title text,
  add column if not exists description text,
  add column if not exists category text,
  add column if not exists audience text,
  add column if not exists status text,
  add column if not exists approval_status text,
  add column if not exists is_approved boolean not null default false,
  add column if not exists is_published boolean not null default false,
  add column if not exists file_name text,
  add column if not exists original_filename text,
  add column if not exists mime_type text,
  add column if not exists storage_path text,
  add column if not exists department_id bigint,
  add column if not exists uploaded_by uuid,
  add column if not exists created_by uuid,
  add column if not exists created_at timestamptz not null default now();

-- Filename compatibility:
--   original_filename is authoritative and was never overwritten.
--   If only file_name exists, it is copied once into the missing original_filename.
--   file_name is then synchronized as a compatibility alias for existing frontend code.
update public.company_documents
set original_filename = file_name
where original_filename is null
  and file_name is not null;

update public.company_documents
set file_name = original_filename
where original_filename is not null
  and file_name is distinct from original_filename;

-- Approval/publication precedence:
-- 1. A non-empty status is authoritative.
-- 2. draft/pending/rejected/unpublished statuses never become approved/published.
-- 3. status='approved' requires is_approved=true and is_published=true (unless
--    is_published is NULL, in which case approved means published for legacy rows).
-- 4. status='published' requires both flags true.
-- 5. Legacy rows with no status use approval_status/is_approved/is_published.

update public.company_documents
set is_approved = false,
    is_published = false
where lower(coalesce(status, '')) in ('draft', 'pending', 'pending approval', 'rejected', 'unpublished')
  and (coalesce(is_approved, false) is distinct from false
       or coalesce(is_published, false) is distinct from false);

update public.company_documents
set is_approved = true
where lower(coalesce(status, '')) = 'approved'
  and coalesce(is_approved, false) = false;

update public.company_documents
set is_published = true
where lower(coalesce(status, '')) in ('approved', 'published')
  and is_published is null;

update public.company_documents
set is_published = true
where lower(coalesce(status, '')) = 'published'
  and coalesce(is_published, false) = false;

update public.company_documents
set is_approved = true,
    is_published = true
where lower(coalesce(status, '')) = 'published'
  and (coalesce(is_approved, false) = false or coalesce(is_published, false) = false);

-- Legacy rows with no status: normalize only explicit approval evidence.
update public.company_documents
set status = lower(btrim(approval_status)),
    is_approved = false,
    is_published = false
where coalesce(btrim(status), '') = ''
  and lower(coalesce(approval_status, '')) in
      ('draft', 'pending', 'pending approval', 'rejected', 'unpublished');

update public.company_documents
set status = 'published',
    is_approved = true,
    is_published = true
where coalesce(btrim(status), '') = ''
  and lower(coalesce(approval_status, '')) = 'published';

update public.company_documents
set status = 'approved',
    is_approved = true,
    is_published = coalesce(is_published, true)
where coalesce(btrim(status), '') = ''
  and lower(coalesce(approval_status, '')) = 'approved';

update public.company_documents
set status = 'approved',
    is_approved = true,
    is_published = coalesce(is_published, true)
where coalesce(btrim(status), '') = ''
  and coalesce(btrim(approval_status), '') = ''
  and coalesce(is_approved, false) = true;

update public.company_documents
set approval_status = 'approved'
where lower(coalesce(status, '')) in ('approved', 'published')
  and coalesce(btrim(approval_status), '') = '';

alter table public.company_document_recipients
  add column if not exists document_id uuid,
  add column if not exists user_id uuid,
  add column if not exists department_id bigint,
  add column if not exists role text,
  add column if not exists created_at timestamptz not null default now();

create index if not exists company_documents_created_idx
  on public.company_documents(created_at desc);
create index if not exists company_documents_audience_idx
  on public.company_documents(status, is_approved, is_published);
create index if not exists company_document_recipients_document_idx
  on public.company_document_recipients(document_id);
create index if not exists company_document_recipients_user_idx
  on public.company_document_recipients(user_id);
create index if not exists company_document_recipients_department_idx
  on public.company_document_recipients(department_id);
create index if not exists company_document_recipients_role_idx
  on public.company_document_recipients(role);

-- Detect duplicates and report them without deleting production records.
-- Duplicate-prevention indexes are skipped until duplicates are reviewed.
do $$
declare
  duplicate_user_count bigint;
  duplicate_department_count bigint;
  duplicate_role_count bigint;
begin
  select count(*) into duplicate_user_count
  from (
    select document_id, user_id
    from public.company_document_recipients
    where user_id is not null
    group by document_id, user_id
    having count(*) > 1
  ) duplicates;

  select count(*) into duplicate_department_count
  from (
    select document_id, department_id
    from public.company_document_recipients
    where department_id is not null
    group by document_id, department_id
    having count(*) > 1
  ) duplicates;

  select count(*) into duplicate_role_count
  from (
    select document_id, lower(btrim(role)) role_key
    from public.company_document_recipients
    where role is not null and btrim(role) <> ''
    group by document_id, lower(btrim(role))
    having count(*) > 1
  ) duplicates;

  if duplicate_user_count > 0
     or duplicate_department_count > 0
     or duplicate_role_count > 0
  then
    raise notice 'Document recipient duplicates detected: user=%, department=%, role=%',
      duplicate_user_count, duplicate_department_count, duplicate_role_count;
  else
    raise notice 'No duplicate document recipient records detected.';
  end;
end $$;

do $$
begin
  if not exists (
    select 1
    from (
      select document_id, user_id
      from public.company_document_recipients
      where user_id is not null
      group by document_id, user_id
      having count(*) > 1
    ) duplicates
  ) then
    execute 'create unique index if not exists company_document_recipients_unique_user
      on public.company_document_recipients(document_id, user_id)
      where user_id is not null';
  end if;

  if not exists (
    select 1
    from (
      select document_id, department_id
      from public.company_document_recipients
      where department_id is not null
      group by document_id, department_id
      having count(*) > 1
    ) duplicates
  ) then
    execute 'create unique index if not exists company_document_recipients_unique_department
      on public.company_document_recipients(document_id, department_id)
      where department_id is not null';
  end if;

  if not exists (
    select 1
    from (
      select document_id, lower(btrim(role)) role_key
      from public.company_document_recipients
      where role is not null and btrim(role) <> ''
      group by document_id, lower(btrim(role))
      having count(*) > 1
    ) duplicates
  ) then
    execute 'create unique index if not exists company_document_recipients_unique_role
      on public.company_document_recipients(document_id, lower(btrim(role)))
      where role is not null';
  end if;
end $$;

-- Foreign keys are added only after confirming compatible column types and
-- that no orphaned recipient records exist. Existing assignments are preserved.
do $$
declare
  document_id_type text;
  user_id_type text;
  department_id_type text;
  orphan_count bigint;
begin
  select data_type into document_id_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'company_document_recipients'
    and column_name = 'document_id';

  select data_type into user_id_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'company_document_recipients'
    and column_name = 'user_id';

  select data_type into department_id_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'company_document_recipients'
    and column_name = 'department_id';

  if document_id_type = 'uuid'
     and not exists (
       select 1 from pg_constraint
       where conname = 'company_document_recipients_document_id_fkey'
     )
  then
    select count(*) into orphan_count
    from public.company_document_recipients r
    left join public.company_documents d on d.id = r.document_id
    where r.document_id is not null
      and d.id is null;

    if orphan_count = 0 then
      alter table public.company_document_recipients
        add constraint company_document_recipients_document_id_fkey
        foreign key (document_id)
        references public.company_documents(id)
        on delete cascade;
    else
      raise notice 'Skipped document_id foreign key: % orphan recipient row(s) found.',
        orphan_count;
    end if;
  end if;

  if user_id_type = 'uuid'
     and not exists (
       select 1 from pg_constraint
       where conname = 'company_document_recipients_user_id_fkey'
     )
  then
    select count(*) into orphan_count
    from public.company_document_recipients r
    left join auth.users u on u.id = r.user_id
    where r.user_id is not null
      and u.id is null;

    if orphan_count = 0 then
      alter table public.company_document_recipients
        add constraint company_document_recipients_user_id_fkey
        foreign key (user_id)
        references auth.users(id)
        on delete cascade;
    else
      raise notice 'Skipped user_id foreign key: % orphan recipient row(s) found.',
        orphan_count;
    end if;
  end if;

  if department_id_type = 'bigint'
     and not exists (
       select 1 from pg_constraint
       where conname = 'company_document_recipients_department_id_fkey'
     )
  then
    select count(*) into orphan_count
    from public.company_document_recipients r
    left join public.departments d on d.id = r.department_id
    where r.department_id is not null
      and d.id is null;

    if orphan_count = 0 then
      alter table public.company_document_recipients
        add constraint company_document_recipients_department_id_fkey
        foreign key (department_id)
        references public.departments(id)
        on delete cascade;
    else
      raise notice 'Skipped department_id foreign key: % orphan recipient row(s) found.',
        orphan_count;
    end if;
  end if;
end $$;

alter table public.company_documents enable row level security;
alter table public.company_document_recipients enable row level security;

create or replace function public.is_document_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and lower(role) in ('admin', 'hr', 'manager', 'ceo')
  );
$$;

create or replace function public.can_view_company_document(target_document_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  doc record;
  current_profile record;
  audiences text[];
  effective_status text;
begin
  if auth.uid() is null then
    return false;
  end if;
  if public.is_document_manager() then
    return true;
  end if;

  select * into doc
  from public.company_documents
  where id = target_document_id;

  if doc.id is null
     or coalesce(doc.is_approved, false) = false
     or coalesce(doc.is_published, false) = false
  then
    return false;
  end if;

  select id, role, department_id
  into current_profile
  from public.profiles
  where id = auth.uid();

  if current_profile.id is null then
    return false;
  end if;

  effective_status := lower(coalesce(doc.status, doc.approval_status, ''));
  if effective_status in ('draft', 'pending', 'pending approval', 'rejected', 'unpublished') then
    return false;
  end if;

  audiences := regexp_split_to_array(lower(coalesce(doc.audience, '')), '[,\s]+');
  if 'all' = any(audiences) or 'all_staff' = any(audiences) then
    return true;
  end if;
  if 'all_interns' = any(audiences)
     and lower(coalesce(current_profile.role, '')) = 'intern'
  then
    return true;
  end if;
  if 'admin_only' = any(audiences)
     and lower(coalesce(current_profile.role, '')) in ('admin', 'hr', 'manager', 'ceo')
  then
    return true;
  end if;

  return exists (
    select 1
    from public.company_document_recipients r
    where r.document_id = target_document_id
      and (
        r.user_id = auth.uid()
        or (
          r.department_id is not null
          and r.department_id = current_profile.department_id
        )
        or (
          r.role is not null
          and lower(r.role) = lower(coalesce(current_profile.role, ''))
        )
      )
  );
end;
$$;

revoke all on function public.is_document_manager() from public, anon;
grant execute on function public.is_document_manager() to authenticated;
revoke all on function public.can_view_company_document(uuid) from public, anon;
grant execute on function public.can_view_company_document(uuid) to authenticated;

drop policy if exists "Company documents: managers manage" on public.company_documents;
drop policy if exists "Company documents: visible read" on public.company_documents;
create policy "Company documents: managers manage"
  on public.company_documents
  for all
  to authenticated
  using (public.is_document_manager())
  with check (public.is_document_manager());
create policy "Company documents: visible read"
  on public.company_documents
  for select
  to authenticated
  using (public.can_view_company_document(id));

drop policy if exists "Document recipients: managers manage" on public.company_document_recipients;
drop policy if exists "Document recipients: authorized read" on public.company_document_recipients;
create policy "Document recipients: managers manage"
  on public.company_document_recipients
  for all
  to authenticated
  using (public.is_document_manager())
  with check (public.is_document_manager());
create policy "Document recipients: authorized read"
  on public.company_document_recipients
  for select
  to authenticated
  using (
    public.is_document_manager()
    or user_id = auth.uid()
    or exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and (
          (company_document_recipients.department_id is not null
           and company_document_recipients.department_id = p.department_id)
          or (
            company_document_recipients.role is not null
            and lower(company_document_recipients.role) = lower(p.role)
          )
        )
    )
  );

grant select on public.company_documents to authenticated;
grant insert, update, delete on public.company_documents to authenticated;
grant select on public.company_document_recipients to authenticated;
grant insert, update, delete on public.company_document_recipients to authenticated;

-- Preserve the existing private bucket. Do not drop unrelated or legacy policies.
-- Existing Storage configuration is only constrained to private and 25 MB.
do $$
begin
  if not exists (
    select 1
    from storage.buckets
    where id = 'vsas-documents'
  ) then
    raise exception 'Required production Storage bucket vsas-documents does not exist.';
  end if;
end $$;

update storage.buckets
set public = false,
    file_size_limit = 26214400
where id = 'vsas-documents';

-- Preflight every existing storage.objects policy. PostgreSQL permissive policies
-- combine with OR, so an unrelated-looking authenticated-only or bucket-wide
-- policy can broaden vsas-documents access. This migration does not silently
-- drop or weaken any existing policy. It reports it and stops with the exact
-- policy name when a conflicting permissive policy is found.
do $$
declare
  policy_record record;
  expression text;
begin
  for policy_record in
    select policyname, cmd, roles, coalesce(qual, '') as qual,
           coalesce(with_check, '') as with_check
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
  loop
    expression := lower(policy_record.qual || ' ' || policy_record.with_check);

    if expression like '%vsas-documents%' then
      raise notice 'Existing VSAS Storage policy: name=%, command=%, roles=%, expression=%',
        policy_record.policyname,
        policy_record.cmd,
        policy_record.roles,
        expression;

      if policy_record.cmd = 'SELECT'
         and expression not like '%can_view_company_document%'
      then
        raise exception
          'Conflicting VSAS Storage SELECT policy "%". It is permissive and may expose documents; remove or replace only this policy after a manual authorization review.',
          policy_record.policyname;
      end if;

      if policy_record.cmd = 'INSERT'
         and expression not like '%is_document_manager%'
      then
        raise exception
          'Conflicting VSAS Storage INSERT policy "%". It is permissive and may allow unauthorized uploads; remove or replace only this policy after a manual authorization review.',
          policy_record.policyname;
      end if;

      if policy_record.cmd in ('UPDATE', 'DELETE')
         and expression not like '%is_document_manager%'
      then
        raise exception
          'Conflicting VSAS Storage % policy "%". It is permissive and may allow unauthorized document changes; remove or replace only this policy after a manual authorization review.',
          policy_record.cmd, policy_record.policyname;
      end if;

      if policy_record.cmd = 'ALL'
         and expression not like '%is_document_manager%'
      then
        raise exception
          'Conflicting VSAS Storage ALL policy "%". It is permissive and may expose or modify documents; remove or replace only this policy after a manual authorization review.',
          policy_record.policyname;
      end if;
    elsif expression not like '%bucket_id%'
       and expression not like '%vsas-documents%'
       and expression not like '%avatars%'
       and policy_record.roles::text not like '%service_role%'
    then
      raise exception
        'Potentially bucket-wide storage.objects policy "%". It does not limit itself to a bucket and can be combined with OR for vsas-documents. Remove or replace only this policy after a manual authorization review.',
        policy_record.policyname;
    end if;
  end loop;
end $$;

-- Add narrowly named policies only when absent. Existing policy names and
-- unrelated policies are preserved; no public Storage access is added.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'VSAS documents: managers upload'
  ) then
    execute $policy$
      create policy "VSAS documents: managers upload"
      on storage.objects for insert to authenticated
      with check (
        bucket_id = 'vsas-documents'
        and public.is_document_manager()
      )
    $policy$;
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'VSAS documents: authorized download'
  ) then
    execute $policy$
      create policy "VSAS documents: authorized download"
      on storage.objects for select to authenticated
      using (
        bucket_id = 'vsas-documents'
        and exists (
          select 1
          from public.company_documents d
          where d.storage_path = name
            and public.can_view_company_document(d.id)
        )
      )
    $policy$;
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'VSAS documents: managers update'
  ) then
    execute $policy$
      create policy "VSAS documents: managers update"
      on storage.objects for update to authenticated
      using (bucket_id = 'vsas-documents' and public.is_document_manager())
      with check (bucket_id = 'vsas-documents' and public.is_document_manager())
    $policy$;
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'VSAS documents: managers delete'
  ) then
    execute $policy$
      create policy "VSAS documents: managers delete"
      on storage.objects for delete to authenticated
      using (bucket_id = 'vsas-documents' and public.is_document_manager())
    $policy$;
  end if;
end $$;
