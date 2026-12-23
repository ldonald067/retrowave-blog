-- The report webhook sends the publishable key instead of the legacy anon key.
--
-- Same trigger as 20260801000000, which records why it exists. The key only gets
-- the request past verify_jwt; notify-report trusts nothing in it but the
-- report's id. It is public (the site and the app ship it), so unlike the old
-- header it can be written down here. It goes in apikey: it is not a JWT.
-- If the publishable key is ever replaced, this trigger needs the new one.
create or replace trigger notify_on_report
  after insert on public.content_reports
  for each row execute function supabase_functions.http_request(
    'https://vzrdnyvoxvjlmymnhbjv.supabase.co/functions/v1/notify-report',
    'POST',
    '{"Content-type":"application/json","apikey":"sb_publishable_hBaFsmbamyuF2dVzKbc3Vw_pop19Lg3"}',
    '{}',
    '5000'
  );

notify pgrst, 'reload schema';
