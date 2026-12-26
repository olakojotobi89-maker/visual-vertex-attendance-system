-- Additive workforce RLS for tables found in the live schema.
-- A table is skipped unless every column used by its policies exists.

create or replace function public.is_staff_manager()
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
      and is_active is not false
      and lower(role) in ('admin', 'hr', 'manager')
  );
$$;

create or replace function public.is_vvas_admin()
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
      and is_active is not false
      and lower(role) = 'admin'
  );
$$;

revoke all on function public.is_staff_manager() from public, anon;
grant execute on function public.is_staff_manager() to authenticated;
revoke all on function public.is_vvas_admin() from public, anon;
grant execute on function public.is_vvas_admin() to authenticated;

do $$
declare
  missing_columns integer;
begin
  if to_regclass('public.vsas_tasks') is not null then
    select count(*) into missing_columns
    from (values ('id'), ('created_by'), ('assigned_to')) required(column_name)
    where not exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'vsas_tasks'
        and column_name = required.column_name
    );

    if missing_columns = 0 then
      alter table public.vsas_tasks enable row level security;
      revoke all on public.vsas_tasks from anon, authenticated;
      drop policy if exists "Tasks: own or manager read" on public.vsas_tasks;
      drop policy if exists "Tasks: managers insert" on public.vsas_tasks;
      drop policy if exists "Tasks: assignee or manager update" on public.vsas_tasks;
      drop policy if exists "Tasks: managers delete" on public.vsas_tasks;
      create policy "Tasks: own or manager read" on public.vsas_tasks for select to authenticated
        using (public.is_staff_manager() or created_by = auth.uid() or assigned_to = auth.uid());
      create policy "Tasks: managers insert" on public.vsas_tasks for insert to authenticated
        with check (public.is_staff_manager() and created_by = auth.uid());
      create policy "Tasks: assignee or manager update" on public.vsas_tasks for update to authenticated
        using (public.is_staff_manager() or assigned_to = auth.uid())
        with check (public.is_staff_manager() or assigned_to = auth.uid());
      create policy "Tasks: managers delete" on public.vsas_tasks for delete to authenticated
        using (public.is_staff_manager());
      grant select, insert, update, delete on public.vsas_tasks to authenticated;
    else
      raise notice 'Skipped vsas_tasks RLS: required ownership columns are missing.';
    end if;
  else
    raise notice 'Skipped vsas_tasks RLS: table is not present.';
  end if;

  if to_regclass('public.vsas_leave_requests') is not null then
    select count(*) into missing_columns
    from (values ('id'), ('requester_id')) required(column_name)
    where not exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'vsas_leave_requests'
        and column_name = required.column_name
    );

    if missing_columns = 0 then
      alter table public.vsas_leave_requests enable row level security;
      revoke all on public.vsas_leave_requests from anon, authenticated;
      drop policy if exists "Leave: own or manager read" on public.vsas_leave_requests;
      drop policy if exists "Leave: own insert" on public.vsas_leave_requests;
      drop policy if exists "Leave: own cancellation or manager update" on public.vsas_leave_requests;
      create policy "Leave: own or manager read" on public.vsas_leave_requests for select to authenticated
        using (requester_id = auth.uid() or public.is_staff_manager());
      create policy "Leave: own insert" on public.vsas_leave_requests for insert to authenticated
        with check (requester_id = auth.uid());
      create policy "Leave: own cancellation or manager update" on public.vsas_leave_requests for update to authenticated
        using (requester_id = auth.uid() or public.is_staff_manager())
        with check (requester_id = auth.uid() or public.is_staff_manager());
      grant select, insert, update on public.vsas_leave_requests to authenticated;
    else
      raise notice 'Skipped vsas_leave_requests RLS: required ownership columns are missing.';
    end if;
  else
    raise notice 'Skipped vsas_leave_requests RLS: table is not present.';
  end if;

  if to_regclass('public.vsas_performance_reviews') is not null then
    select count(*) into missing_columns
    from (values ('id'), ('employee_id'), ('reviewer_id'), ('is_published')) required(column_name)
    where not exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'vsas_performance_reviews'
        and column_name = required.column_name
    );

    if missing_columns = 0 then
      alter table public.vsas_performance_reviews enable row level security;
      revoke all on public.vsas_performance_reviews from anon, authenticated;
      drop policy if exists "Performance: own published or manager read" on public.vsas_performance_reviews;
      drop policy if exists "Performance: managers insert" on public.vsas_performance_reviews;
      drop policy if exists "Performance: managers update" on public.vsas_performance_reviews;
      create policy "Performance: own published or manager read" on public.vsas_performance_reviews for select to authenticated
        using (public.is_staff_manager() or (employee_id = auth.uid() and is_published is true));
      create policy "Performance: managers insert" on public.vsas_performance_reviews for insert to authenticated
        with check (public.is_staff_manager() and reviewer_id = auth.uid());
      create policy "Performance: managers update" on public.vsas_performance_reviews for update to authenticated
        using (public.is_staff_manager())
        with check (public.is_staff_manager());
      grant select, insert, update on public.vsas_performance_reviews to authenticated;
    else
      raise notice 'Skipped vsas_performance_reviews RLS: required ownership columns are missing.';
    end if;
  else
    raise notice 'Skipped vsas_performance_reviews RLS: table is not present.';
  end if;

  if to_regclass('public.vsas_helpdesk_tickets') is not null then
    select count(*) into missing_columns
    from (values ('id'), ('requester_id')) required(column_name)
    where not exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'vsas_helpdesk_tickets'
        and column_name = required.column_name
    );

    if missing_columns = 0 then
      alter table public.vsas_helpdesk_tickets enable row level security;
      revoke all on public.vsas_helpdesk_tickets from anon, authenticated;
      drop policy if exists "Helpdesk: own or manager read" on public.vsas_helpdesk_tickets;
      drop policy if exists "Helpdesk: own insert" on public.vsas_helpdesk_tickets;
      drop policy if exists "Helpdesk: own or manager update" on public.vsas_helpdesk_tickets;
      create policy "Helpdesk: own or manager read" on public.vsas_helpdesk_tickets for select to authenticated
        using (requester_id = auth.uid() or public.is_staff_manager());
      create policy "Helpdesk: own insert" on public.vsas_helpdesk_tickets for insert to authenticated
        with check (requester_id = auth.uid());
      create policy "Helpdesk: own or manager update" on public.vsas_helpdesk_tickets for update to authenticated
        using (requester_id = auth.uid() or public.is_staff_manager())
        with check (requester_id = auth.uid() or public.is_staff_manager());
      grant select, insert, update on public.vsas_helpdesk_tickets to authenticated;
    else
      raise notice 'Skipped vsas_helpdesk_tickets RLS: required ownership columns are missing.';
    end if;
  else
    raise notice 'Skipped vsas_helpdesk_tickets RLS: table is not present.';
  end if;
end $$;
