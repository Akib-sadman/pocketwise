-- 0043 enabled row-level security on group_member_share_links but added no policies,
-- so every statement the app runs as app_runtime was rejected ("Generate link" -> 500).
-- Only the group creator may manage a member's share link; the public read path
-- (resolve + last_viewed_at) uses app_system, which bypasses RLS.
create policy "group_member_share_links_select" on public.group_member_share_links for select to app_runtime
  using (private.is_group_creator(group_id));

create policy "group_member_share_links_insert" on public.group_member_share_links for insert to app_runtime
  with check (private.is_group_creator(group_id) and created_by = (select private.current_user_id()));

create policy "group_member_share_links_update" on public.group_member_share_links for update to app_runtime
  using (private.is_group_creator(group_id))
  with check (private.is_group_creator(group_id));

create policy "group_member_share_links_delete" on public.group_member_share_links for delete to app_runtime
  using (private.is_group_creator(group_id));
