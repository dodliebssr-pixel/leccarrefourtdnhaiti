create table public.analytics_visitors (
  visitor_id uuid primary key,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table public.analytics_sessions (
  session_id uuid primary key,
  visitor_id uuid not null references public.analytics_visitors(visitor_id) on delete cascade,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  duration_seconds integer not null default 0 check (duration_seconds between 0 and 86400),
  device_type text not null check (device_type in ('mobile', 'desktop', 'tablet')),
  browser text not null check (char_length(browser) <= 80),
  operating_system text not null check (char_length(operating_system) <= 80),
  country text check (country is null or char_length(country) <= 100),
  city text check (city is null or char_length(city) <= 100),
  traffic_source text not null check (traffic_source in ('Google', 'Facebook', 'WhatsApp', 'TikTok', 'Direct', 'Autres'))
);

create table public.analytics_page_views (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.analytics_sessions(session_id) on delete cascade,
  path text not null check (path like '/%' and char_length(path) <= 2048),
  viewed_at timestamptz not null default now()
);

create index analytics_sessions_started_at_idx on public.analytics_sessions (started_at desc);
create index analytics_sessions_last_seen_at_idx on public.analytics_sessions (last_seen_at desc);
create index analytics_sessions_visitor_started_idx on public.analytics_sessions (visitor_id, started_at desc);
create index analytics_sessions_country_idx on public.analytics_sessions (country) where country is not null;
create index analytics_sessions_device_idx on public.analytics_sessions (device_type);
create index analytics_sessions_source_idx on public.analytics_sessions (traffic_source);
create index analytics_page_views_viewed_at_idx on public.analytics_page_views (viewed_at desc);
create index analytics_page_views_path_viewed_idx on public.analytics_page_views (path, viewed_at desc);
create index analytics_page_views_session_idx on public.analytics_page_views (session_id);

alter table public.analytics_visitors enable row level security;
alter table public.analytics_sessions enable row level security;
alter table public.analytics_page_views enable row level security;

grant select on public.analytics_visitors, public.analytics_sessions, public.analytics_page_views to authenticated;

create policy "Admins can read analytics visitors"
  on public.analytics_visitors for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "Admins can read analytics sessions"
  on public.analytics_sessions for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "Admins can read analytics page views"
  on public.analytics_page_views for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create function public.track_analytics_page_view(
  p_visitor_id uuid,
  p_session_id uuid,
  p_path text,
  p_device_type text,
  p_browser text,
  p_operating_system text,
  p_traffic_source text,
  p_elapsed_seconds integer default 0,
  p_country text default null,
  p_city text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_path is null or p_path not like '/%' or char_length(p_path) > 2048 then
    raise exception 'Invalid page path';
  end if;
  if p_device_type not in ('mobile', 'desktop', 'tablet') then
    raise exception 'Invalid device type';
  end if;
  if p_traffic_source not in ('Google', 'Facebook', 'WhatsApp', 'TikTok', 'Direct', 'Autres') then
    raise exception 'Invalid traffic source';
  end if;
  if char_length(coalesce(p_browser, '')) > 80 or char_length(coalesce(p_operating_system, '')) > 80 then
    raise exception 'Invalid technology value';
  end if;
  if char_length(coalesce(p_country, '')) > 100 or char_length(coalesce(p_city, '')) > 100 then
    raise exception 'Invalid geographic value';
  end if;

  insert into public.analytics_visitors (visitor_id)
  values (p_visitor_id)
  on conflict (visitor_id) do update set last_seen_at = now();

  insert into public.analytics_sessions (
    session_id, visitor_id, device_type, browser, operating_system, traffic_source, country, city
  ) values (
    p_session_id, p_visitor_id, p_device_type, p_browser, p_operating_system, p_traffic_source,
    nullif(p_country, ''), nullif(p_city, '')
  )
  on conflict (session_id) do update set
    last_seen_at = now(),
    duration_seconds = least(
      86400,
      public.analytics_sessions.duration_seconds + case
        when public.analytics_sessions.last_seen_at <= now() - interval '20 seconds'
          then least(greatest(coalesce(p_elapsed_seconds, 0), 0), 60)
        else 0
      end
    )
  where public.analytics_sessions.visitor_id = excluded.visitor_id;

  insert into public.analytics_page_views (session_id, path)
  values (p_session_id, p_path);
end;
$$;

create function public.touch_analytics_session(
  p_visitor_id uuid,
  p_session_id uuid,
  p_elapsed_seconds integer default 30
)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.analytics_sessions
  set last_seen_at = now(),
      duration_seconds = least(86400, duration_seconds + least(greatest(coalesce(p_elapsed_seconds, 0), 0), 60))
  where session_id = p_session_id
    and visitor_id = p_visitor_id
    and last_seen_at <= now() - interval '20 seconds';

  update public.analytics_visitors
  set last_seen_at = now()
  where visitor_id = p_visitor_id;
$$;

create function public.get_analytics_dashboard(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  result jsonb;
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '31 days' then
    raise exception 'Invalid analytics date range';
  end if;

  select jsonb_build_object(
    'summary', jsonb_build_object(
      'visitors', (select count(distinct visitor_id) from public.analytics_sessions where started_at >= p_from and started_at < p_to),
      'pageViews', (select count(*) from public.analytics_page_views where viewed_at >= p_from and viewed_at < p_to),
      'activeVisitors', (select count(distinct visitor_id) from public.analytics_sessions where last_seen_at >= now() - interval '5 minutes'),
      'averageDurationSeconds', coalesce((select round(avg(duration_seconds))::integer from public.analytics_sessions where started_at >= p_from and started_at < p_to), 0),
      'newVisitors', (select count(*) from public.analytics_visitors where first_seen_at >= p_from and first_seen_at < p_to),
      'returningVisitors', (select count(distinct s.visitor_id) from public.analytics_sessions s join public.analytics_visitors v using (visitor_id) where s.started_at >= p_from and s.started_at < p_to and v.first_seen_at < p_from)
    ),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('date', days.day::date, 'visitors', coalesce(v.visitors, 0), 'pageViews', coalesce(p.page_views, 0)) order by days.day)
      from generate_series(date_trunc('day', p_from), date_trunc('day', p_to - interval '1 second'), interval '1 day') as days(day)
      left join lateral (
        select count(distinct visitor_id) as visitors from public.analytics_sessions
        where started_at >= days.day and started_at < days.day + interval '1 day'
      ) v on true
      left join lateral (
        select count(*) as page_views from public.analytics_page_views
        where viewed_at >= days.day and viewed_at < days.day + interval '1 day'
      ) p on true
    ), '[]'::jsonb),
    'topPages', coalesce((select jsonb_agg(jsonb_build_object('path', path, 'views', views) order by views desc) from (select path, count(*) as views from public.analytics_page_views where viewed_at >= p_from and viewed_at < p_to group by path order by count(*) desc limit 10) pages), '[]'::jsonb),
    'countries', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(country, 'Non renseigné'), 'visitors', visitors) order by visitors desc) from (select country, count(distinct visitor_id) as visitors from public.analytics_sessions where started_at >= p_from and started_at < p_to group by country order by count(distinct visitor_id) desc limit 10) locations), '[]'::jsonb),
    'cities', coalesce((select jsonb_agg(jsonb_build_object('name', city, 'visitors', visitors) order by visitors desc) from (select city, count(distinct visitor_id) as visitors from public.analytics_sessions where started_at >= p_from and started_at < p_to and city is not null group by city order by count(distinct visitor_id) desc limit 10) locations), '[]'::jsonb),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('name', device_type, 'visitors', visitors) order by visitors desc) from (select device_type, count(distinct visitor_id) as visitors from public.analytics_sessions where started_at >= p_from and started_at < p_to group by device_type) devices), '[]'::jsonb),
    'browsers', coalesce((select jsonb_agg(jsonb_build_object('name', browser, 'visitors', visitors) order by visitors desc) from (select browser, count(distinct visitor_id) as visitors from public.analytics_sessions where started_at >= p_from and started_at < p_to group by browser order by count(distinct visitor_id) desc limit 8) browsers), '[]'::jsonb),
    'operatingSystems', coalesce((select jsonb_agg(jsonb_build_object('name', operating_system, 'visitors', visitors) order by visitors desc) from (select operating_system, count(distinct visitor_id) as visitors from public.analytics_sessions where started_at >= p_from and started_at < p_to group by operating_system order by count(distinct visitor_id) desc limit 8) systems), '[]'::jsonb),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('name', traffic_source, 'visitors', visitors) order by visitors desc) from (select traffic_source, count(distinct visitor_id) as visitors from public.analytics_sessions where started_at >= p_from and started_at < p_to group by traffic_source) sources), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

revoke all on public.analytics_visitors, public.analytics_sessions, public.analytics_page_views from anon;
revoke insert, update, delete on public.analytics_visitors, public.analytics_sessions, public.analytics_page_views from authenticated;
revoke all on function public.track_analytics_page_view(uuid, uuid, text, text, text, text, text, integer, text, text) from public;
revoke all on function public.touch_analytics_session(uuid, uuid, integer) from public;
revoke all on function public.get_analytics_dashboard(timestamptz, timestamptz) from public, anon;
grant execute on function public.track_analytics_page_view(uuid, uuid, text, text, text, text, text, integer, text, text) to anon, authenticated;
grant execute on function public.touch_analytics_session(uuid, uuid, integer) to anon, authenticated;
grant execute on function public.get_analytics_dashboard(timestamptz, timestamptz) to authenticated;