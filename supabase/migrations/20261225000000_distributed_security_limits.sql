-- Shared database-backed request limits for Edge Functions.
-- This is intentionally non-destructive and does not replace Auth or RLS.

create table if not exists public.vsas_rate_limits (
  key text primary key,
  window_count integer not null default 0,
  window_reset_at timestamptz not null
);

revoke all on table public.vsas_rate_limits from anon, authenticated;

create or replace function public.consume_vsas_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer default 60
)
returns table(allowed boolean, retry_after integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_reset timestamptz;
  v_count integer;
begin
  if p_key is null or btrim(p_key) = '' or p_limit < 1 or p_window_seconds < 1 then
    return query select false, 1;
    return;
  end if;

  insert into public.vsas_rate_limits(key, window_count, window_reset_at)
  values (p_key, 1, v_now + make_interval(secs => p_window_seconds))
  on conflict (key) do update
  set
    window_count = case
      when public.vsas_rate_limits.window_reset_at <= v_now then 1
      else public.vsas_rate_limits.window_count + 1
    end,
    window_reset_at = case
      when public.vsas_rate_limits.window_reset_at <= v_now
        then v_now + make_interval(secs => p_window_seconds)
      else public.vsas_rate_limits.window_reset_at
    end
  returning window_count, window_reset_at into v_count, v_reset;

  allowed := v_count <= p_limit;
  retry_after := greatest(0, ceil(extract(epoch from (v_reset - v_now)))::integer);
  return next;
end;
$$;

revoke all on function public.consume_vsas_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_vsas_rate_limit(text, integer, integer) to service_role;
