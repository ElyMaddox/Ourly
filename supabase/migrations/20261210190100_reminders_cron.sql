-- Every minute, ask the website to send due reminders (Vercel's free plan only
-- runs its own cron once a day). The shared secret lives in Vault as
-- "reminders_secret" and must match REMINDERS_SECRET in Vercel. Set it with:
--   select vault.create_secret('<secret>', 'reminders_secret');
-- or, to change it later:
--   select vault.update_secret((select id from vault.secrets where name = 'reminders_secret'), '<secret>');
-- If the site moves, unschedule and schedule again with the new URL.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'send-reminders',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://ourly-jade.vercel.app/api/reminders/send',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'authorization', 'Bearer ' || coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'reminders_secret'), '')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);
