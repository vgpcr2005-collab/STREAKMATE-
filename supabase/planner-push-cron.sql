-- Store streakmate_project_url and streakmate_planner_cron_secret in Vault first.
select cron.schedule('streakmate-planner-push','* * * * *',$job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='streakmate_project_url')
      || '/functions/v1/planner-push',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='streakmate_planner_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  )
$job$);
