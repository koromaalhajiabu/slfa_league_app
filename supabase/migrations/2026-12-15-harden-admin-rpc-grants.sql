begin;
revoke all on function
  public.admin_list_match_comments(text),
  public.moderate_match_comment(bigint, text),
  public.admin_list_squad_transfers(text),
  public.request_squad_transfer(bigint, uuid),
  public.admin_list_cup_ties(bigint, bigint),
  public.admin_create_poll(text, text[]),
  public.admin_close_poll(bigint),
  public.admin_list_polls(),
  public.admin_list_club_registration_applications(text),
  public.admin_list_club_profile_change_requests(text)
from public, anon;

grant execute on function
  public.admin_list_match_comments(text),
  public.moderate_match_comment(bigint, text),
  public.admin_list_squad_transfers(text),
  public.request_squad_transfer(bigint, uuid),
  public.admin_list_cup_ties(bigint, bigint),
  public.admin_create_poll(text, text[]),
  public.admin_close_poll(bigint),
  public.admin_list_polls(),
  public.admin_list_club_registration_applications(text),
  public.admin_list_club_profile_change_requests(text)
to authenticated;
commit;
notify pgrst, 'reload schema';
