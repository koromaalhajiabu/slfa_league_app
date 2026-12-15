begin;
grant execute on function public.open_polls(text) to anon, authenticated;
grant execute on function public.cast_poll_vote(bigint, bigint, text) to anon, authenticated;
commit;
notify pgrst, 'reload schema';
