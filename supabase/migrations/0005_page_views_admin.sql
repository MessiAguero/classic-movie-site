-- ============================================================
-- 访问统计 · 管理员可读
-- ============================================================
-- 线上后台页 admin.html 用管理员账号（Supabase Auth）登录后读取 page_views，
-- 借 is_admin() 判断是否为管理员；匿名用户仍不可见任何访问数据。

drop policy if exists page_views_admin_select on public.page_views;
create policy page_views_admin_select on public.page_views
  for select using (public.is_admin());
