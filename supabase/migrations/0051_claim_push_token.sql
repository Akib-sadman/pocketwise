-- A phone that is signed out and then signed in as someone else presents the same push token again. Moving the token
-- to the new account means changing a row the new account cannot see, which row-level security rightly refuses, so
-- the move is done by this one narrow function (same pattern as the other helpers in the private schema). It only
-- ever assigns the token to the account making the request.
create or replace function private.claim_push_token(p_token text, p_platform text)
returns public.device_push_tokens
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting_user uuid := private.current_user_id();
  claimed public.device_push_tokens;
begin
  if acting_user is null then
    raise exception 'claim_push_token needs an acting user' using errcode = '28000';
  end if;

  insert into public.device_push_tokens (user_id, token, platform)
  values (acting_user, p_token, p_platform)
  on conflict (token) do update
    set user_id = acting_user, platform = p_platform, updated_at = now()
  returning * into claimed;

  return claimed;
end
$$;

alter function private.claim_push_token(text, text) owner to app_system;
revoke all on function private.claim_push_token(text, text) from public;
grant execute on function private.claim_push_token(text, text) to app_runtime;
