-- Restaurant désactivé (Gestion : « plus de tâches ni d'alertes, l'historique reste ») : la promesse n'était pas tenue
-- côté serveur. Désormais : aucune tâche générée, aucune relance ni anomalie automatique pour un restaurant inactif.
-- Sert aussi à préparer un restaurant (ex. pilote de Plaisir) avant son démarrage, sans alertes inutiles.
create or replace function generer_taches(p_jour date default (now() at time zone 'Europe/Paris')::date)
returns int language plpgsql security definer set search_path = public, extensions as $$
declare n int;
begin
  if auth.jwt() is not null and not est_siege() then   -- appel depuis une tablette (la tâche planifiée n'a pas de jeton)
    return generer_taches_du_site();
  end if;
  insert into taches (site_id, modele_id, type, titre, jour, echeance)
  select m.site_id, m.id, m.type, m.titre, p_jour,
         (p_jour + m.heure_limite) at time zone 'Europe/Paris'
  from taches_modeles m join sites s on s.id = m.site_id and s.actif   -- restaurant désactivé : plus de tâches
  where m.actif and extract(isodow from p_jour)::smallint = any (m.jours)
  on conflict (modele_id, jour) do nothing;
  get diagnostics n = row_count;
  return n + generer_nettoyages(p_jour);
end $$;

create or replace function escalader() returns int language plpgsql security definer set search_path = public, extensions as $$
declare n int := 0; k int; e jsonb; h jsonb;
begin
  select valeur into e from reglages where cle = 'escalade_min';
  select valeur into h from reglages where cle = 'anomalie_h';

  -- Tâches en retard : chef à +30 min, responsable à +2 h ; non faite en fin de journée → anomalie.
  with c as (
    update taches t set escalade = 1
    where faite_at is null and escalade < 1 and now() > echeance + make_interval(mins => (e->>'chef')::int)
      and exists (select 1 from sites s where s.id = t.site_id and s.actif)
    returning t.*
  ) insert into notifications (site_id, destinataire, titre, ref_table, ref_id, niveau)
    select site_id, 'chef', 'En retard : ' || titre, 'taches', id, 1 from c on conflict do nothing;
  get diagnostics k = row_count; n := n + k;

  with c as (
    update taches t set escalade = 2
    where faite_at is null and escalade < 2 and now() > echeance + make_interval(mins => (e->>'responsable')::int)
      and exists (select 1 from sites s where s.id = t.site_id and s.actif)
    returning t.*
  ) insert into notifications (site_id, destinataire, titre, ref_table, ref_id, niveau)
    select site_id, 'responsable', 'Toujours pas fait : ' || titre, 'taches', id, 2 from c on conflict do nothing;
  get diagnostics k = row_count; n := n + k;

  insert into anomalies (site_id, source, ref_id, categorie, gravite, titre)
  select t.site_id, 'tache', t.id, 'Tâche non faite', 'majeure', 'Tâche non faite : ' || t.titre || ' (' || to_char(t.jour, 'DD/MM') || ')'
  from taches t
  where t.faite_at is null and t.jour < (now() at time zone 'Europe/Paris')::date and exists (select 1 from sites s where s.id = t.site_id and s.actif)
    and not exists (select 1 from anomalies a where a.source = 'tache' and a.ref_id = t.id);
  get diagnostics k = row_count; n := n + k;

  -- Anomalies : critique → siège tout de suite ; majeure non traitée sous 24 h, mineure sous 72 h → siège.
  insert into notifications (site_id, destinataire, titre, ref_table, ref_id, niveau)
  select site_id, 'siege', 'Critique : ' || titre, 'anomalies', id, 1
  from anomalies a where gravite = 'critique' and statut = 'ouverte' and exists (select 1 from sites s where s.id = a.site_id and s.actif)
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;

  with c as (
    update anomalies a set escalade = 1
    where statut = 'ouverte' and escalade < 1 and gravite <> 'critique' and exists (select 1 from sites s where s.id = a.site_id and s.actif)
      and now() > cree_at + make_interval(hours => (h->>(gravite::text))::int)
    returning a.*
  ) insert into notifications (site_id, destinataire, titre, ref_table, ref_id, niveau)
    select site_id, 'siege', 'Non traitée : ' || titre, 'anomalies', id, 2 from c on conflict do nothing;
  get diagnostics k = row_count; n := n + k;

  return n;
end $$;
