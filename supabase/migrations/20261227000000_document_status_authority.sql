-- Forward-only correction for Document Centre status authority.
-- Applies only trigger/function behavior; it does not rewrite existing rows.

create or replace function public.normalize_company_document_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is not null and btrim(new.status) <> '' then
    new.status := lower(btrim(new.status));
    if new.status in ('draft', 'pending', 'pending approval', 'rejected', 'unpublished') then
      new.is_approved := false;
      new.is_published := false;
      new.approval_status := new.status;
    elsif new.status in ('approved', 'published') then
      new.is_approved := true;
      new.is_published := true;
      new.approval_status := new.status;
    end if;
  elsif new.approval_status is not null and btrim(new.approval_status) <> '' then
    if lower(btrim(new.approval_status)) in
      ('draft', 'pending', 'pending approval', 'rejected', 'unpublished')
    then
      new.status := lower(btrim(new.approval_status));
      new.is_approved := false;
      new.is_published := false;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.normalize_company_document_status() from public, anon;
grant execute on function public.normalize_company_document_status() to authenticated;

drop trigger if exists trg_normalize_company_document_status on public.company_documents;
create trigger trg_normalize_company_document_status
before insert or update on public.company_documents
for each row execute function public.normalize_company_document_status();
