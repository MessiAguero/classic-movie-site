-- ============================================================
-- 访问统计 · page_views
-- ============================================================
-- 设计：
--   * 静态站用公开 anon key 调用 track_page_view() 写入（SECURITY DEFINER），
--     不直接暴露表，匿名既不能读也不能直接 insert；
--   * page_views 开启 RLS 且不建任何策略 → anon/authenticated 无权限；
--     本地报表脚本用 service_role（bypassrls）读取；
--   * visitor_id = 浏览器 localStorage 里的随机 ID（统计 UV）；
--     session_id = 标签页会话 ID（区分同一个人多次访问）。

create table if not exists public.page_views (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  path text not null,
  referrer text not null default '',
  visitor_id text not null default '',
  session_id text not null default '',
  ua text not null default ''
);

create index if not exists page_views_created_at_idx on public.page_views (created_at desc);
create index if not exists page_views_path_idx on public.page_views (path);
create index if not exists page_views_visitor_idx on public.page_views (visitor_id);

alter table public.page_views enable row level security;
-- 故意不建策略：匿名无法直接读/写表，只能走 track_page_view()

create or replace function public.track_page_view(
  p_path text,
  p_ref text default '',
  p_vid text default '',
  p_sid text default ''
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ua text;
begin
  begin
    v_ua := coalesce(current_setting('request.headers', true)::json ->> 'user-agent', '');
  exception when others then
    v_ua := '';
  end;
  insert into public.page_views (path, referrer, visitor_id, session_id, ua)
  values (
    left(coalesce(p_path, ''), 300),
    left(coalesce(p_ref, ''), 300),
    left(coalesce(p_vid, ''), 64),
    left(coalesce(p_sid, ''), 64),
    left(v_ua, 300)
  );
end;
$$;

revoke all on function public.track_page_view(text, text, text, text) from public;
grant execute on function public.track_page_view(text, text, text, text) to anon, authenticated;

-- 每日 PV / UV 汇总视图（仅 service_role 可读）
create or replace view public.page_view_daily as
select
  (created_at at time zone 'Asia/Shanghai')::date as day,
  count(*) as pv,
  count(distinct nullif(visitor_id, '')) as uv
from public.page_views
group by 1;

revoke all on public.page_view_daily from anon, authenticated;
