-- Planification des notifications des minuteurs (coffre et pg_cron : uniquement sur Supabase, pas dans les tests locaux).
-- Voir 0048_minuteurs_partages.sql.

-- Clés VAPID dans le coffre. Créées une seule fois par la fonction serveur ; la publique est lisible par les tablettes.
create or replace function enregistrer_cles_push(p_publique text, p_privee text)
returns boolean language plpgsql security definer set search_path = public, extensions, vault as $$
begin
  if exists (select 1 from vault.secrets where name = 'push_vapid_privee') then return false; end if;
  perform vault.create_secret(p_privee, 'push_vapid_privee', 'Clé privée des notifications (minuteurs)');
  perform vault.create_secret(p_publique, 'push_vapid_publique', 'Clé publique des notifications (minuteurs)');
  return true;
end $$;
create or replace function cles_push()
returns jsonb language sql stable security definer set search_path = public, vault as $$
  select jsonb_build_object('publique', (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_publique'),
                            'privee', (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_privee'));
$$;
create or replace function cle_push_publique()
returns text language sql stable security definer set search_path = public, vault as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_publique';
$$;

revoke execute on function enregistrer_cles_push(text, text), cles_push() from public, anon, authenticated;
grant execute on function enregistrer_cles_push(text, text), cles_push() to service_role;
revoke execute on function cle_push_publique() from public, anon;
grant execute on function cle_push_publique() to authenticated;

-- Toutes les minutes : la fonction serveur envoie les notifications dues (même clé d'appel que les alertes).
select cron.schedule('notifier-minuteurs', '* * * * *', $$
  select net.http_post(
    url := 'https://ldsxlovhueuzmhrzofjo.supabase.co/functions/v1/notifier-minuteurs',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imxkc3hsb3ZodWV1em1ocnpvZmpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxMzMyNTgsImV4cCI6MjExMDcwOTI1OH0.7vfkrpw-NoHncKchdT11f4RKio3pVHHtBRqr_Ix9JCk',
      'x-cle-alertes', (select decrypted_secret from vault.decrypted_secrets where name = 'cle_alertes')),
    body := '{}'::jsonb)
  where exists (select 1 from public.minuteurs_en_cours where termine_at is null and debut_at > now() - interval '12 hours');
$$);
