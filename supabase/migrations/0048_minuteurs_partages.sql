-- Minuteurs partagés par le restaurant (retour de Plaisir : le minuteur ne sonnait que si le téléphone du chef restait sur la page).
-- 1. Un minuteur lancé est enregistré tout de suite : tous les appareils du site l'affichent et le font sonner
--    (la tablette de la cuisine, allumée en permanence, sonne même si le téléphone est verrouillé).
-- 2. Notification sur les appareils abonnés, même verrouillés : à l'heure de la sonnerie, puis à l'heure limite si rien n'est fait.
--    Les clés d'envoi (VAPID) sont créées par la fonction serveur et gardées dans le coffre : elles ne passent jamais par personne.
-- Le relevé final reste dans la table minuteurs (inchangée) : cette table-ci ne sert qu'au minuteur en cours.

create table if not exists minuteurs_en_cours (
  id uuid primary key,
  site_id uuid not null references sites(id),
  par uuid references profils(id),
  type text not null check (type in ('refroidissement', 'remise_temperature')),
  libelle text not null,
  debut_at timestamptz not null,
  duree_s int not null check (duree_s > 0),
  alerte_s int not null check (alerte_s > 0),
  sonnerie_s int check (sonnerie_s > 0),
  donnees jsonb not null default '{}',
  cree_at timestamptz not null default now(),
  termine_at timestamptz,
  push_sonnerie_at timestamptz,
  push_limite_at timestamptz
);
create index if not exists minuteurs_en_cours_site on minuteurs_en_cours (site_id) where termine_at is null;
alter table minuteurs_en_cours enable row level security;
revoke all on minuteurs_en_cours from anon, authenticated;

create table if not exists push_abonnements (
  endpoint text primary key,
  site_id uuid not null references sites(id),
  p256dh text not null,
  auth text not null,
  cree_at timestamptz not null default now(),
  vu_at timestamptz not null default now()
);
alter table push_abonnements enable row level security;
revoke all on push_abonnements from anon, authenticated;

-- Tablette : lancer (idempotent : la file d'envoi peut rejouer), terminer, lister ceux du site.
create or replace function demarrer_minuteur(p_id uuid, p_par uuid, p_type text, p_libelle text, p_debut_at timestamptz,
  p_duree_s int, p_alerte_s int, p_sonnerie_s int, p_donnees jsonb)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_site uuid := mon_site();
begin
  if v_site is null then raise exception 'Réservé aux tablettes' using errcode = '42501'; end if;
  if p_par is not null and not exists (select 1 from profils where id = p_par and site_id = v_site) then
    raise exception 'Profil inconnu sur ce site' using errcode = '42501'; end if;
  if p_debut_at > now() + interval '5 minutes' or p_debut_at < now() - interval '12 hours' then
    raise exception 'Heure de début invraisemblable' using errcode = '22023'; end if;
  insert into minuteurs_en_cours (id, site_id, par, type, libelle, debut_at, duree_s, alerte_s, sonnerie_s, donnees)
  values (p_id, v_site, p_par, p_type, left(p_libelle, 120), p_debut_at, p_duree_s, p_alerte_s, p_sonnerie_s, coalesce(p_donnees, '{}'))
  on conflict (id) do nothing;
end $$;

create or replace function terminer_minuteur(p_id uuid)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_site uuid := mon_site();
begin
  if v_site is null then raise exception 'Réservé aux tablettes' using errcode = '42501'; end if;
  update minuteurs_en_cours set termine_at = now() where id = p_id and site_id = v_site and termine_at is null;
end $$;

create or replace function minuteurs_du_site()
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare v_site uuid := mon_site();
begin
  if v_site is null then raise exception 'Réservé aux tablettes' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'type', type, 'libelle', libelle, 'debut_at', debut_at,
      'duree_s', duree_s, 'alerte_s', alerte_s, 'sonnerie_s', sonnerie_s, 'donnees', donnees) order by debut_at)
    from minuteurs_en_cours where site_id = v_site and termine_at is null and debut_at > now() - interval '12 hours'), '[]');
end $$;

create or replace function enregistrer_push(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_site uuid := mon_site();
begin
  if v_site is null then raise exception 'Réservé aux tablettes' using errcode = '42501'; end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 or length(p_p256dh) > 200 or length(p_auth) > 100 then
    raise exception 'Abonnement invalide' using errcode = '22023'; end if;
  insert into push_abonnements (endpoint, site_id, p256dh, auth) values (p_endpoint, v_site, p_p256dh, p_auth)
  on conflict (endpoint) do update set site_id = excluded.site_id, p256dh = excluded.p256dh, auth = excluded.auth, vu_at = now();
end $$;

-- Fonction serveur : prend les notifications dues (une seule fois chacune, même si deux appels se croisent).
create or replace function prendre_notifications_minuteurs()
returns table (minuteur uuid, site_id uuid, moment text, libelle text, type text)
language sql security definer set search_path = public as $$
  with sonnerie as (
    update minuteurs_en_cours m set push_sonnerie_at = now()
    where m.termine_at is null and m.push_sonnerie_at is null and m.sonnerie_s is not null
      and m.debut_at + make_interval(secs => m.sonnerie_s) <= now() and m.debut_at > now() - interval '12 hours'
    returning m.id, m.site_id, 'sonnerie'::text, m.libelle, m.type),
  limite as (
    update minuteurs_en_cours m set push_limite_at = now()
    where m.termine_at is null and m.push_limite_at is null
      and m.debut_at + make_interval(secs => m.alerte_s) <= now() and m.debut_at > now() - interval '12 hours'
    returning m.id, m.site_id, 'limite'::text, m.libelle, m.type)
  select * from sonnerie union all select * from limite;
$$;

revoke execute on function demarrer_minuteur(uuid, uuid, text, text, timestamptz, int, int, int, jsonb), terminer_minuteur(uuid),
  minuteurs_du_site(), enregistrer_push(text, text, text) from public, anon;
grant execute on function demarrer_minuteur(uuid, uuid, text, text, timestamptz, int, int, int, jsonb), terminer_minuteur(uuid),
  minuteurs_du_site(), enregistrer_push(text, text, text) to authenticated;
revoke execute on function prendre_notifications_minuteurs() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function prendre_notifications_minuteurs() to service_role';
  end if;
end $$;

