-- Le chef (ou le responsable) voit sur la tablette ce que son équipe a saisi, jour par jour (7 derniers jours).
-- Retour du pilote de Plaisir. Lecture seule : les corrections restent au siège.
-- Le contenu est celui des preuves du siège (preuves_site, interne), complété par le nettoyage et les minuteurs.

create or replace function preuves_site(p_site uuid, p_jour date)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare d timestamptz := (p_jour::timestamp at time zone 'Europe/Paris'); f timestamptz := ((p_jour + 1)::timestamp at time zone 'Europe/Paris');
begin
  return jsonb_build_object(
    'taches', coalesce((select jsonb_agg(jsonb_build_object('titre', t.titre, 'echeance', t.echeance, 'faite_at', t.faite_at, 'par', p.nom) order by t.echeance)
      from taches t left join profils p on p.id = t.faite_par where t.site_id = p_site and t.jour = p_jour), '[]'),
    'releves', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'enceinte', e.nom, 'valeur', r.valeur, 't_max', r.t_max, 'conforme', r.conforme, 'action', r.action,
        'par', p.nom, 'at', heure_effective(r.at, r.at_client), 'recu_at', r.at, 'correction', correction_de('releves', r.id), 'rattrapage', r.rattrapage_motif) order by heure_effective(r.at, r.at_client), e.ordre)
      from releves r join enceintes e on e.id = r.enceinte_id join profils p on p.id = r.par where r.site_id = p_site and heure_effective(r.at, r.at_client) >= d and heure_effective(r.at, r.at_client) < f), '[]'),
    'huiles', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'friteuse', fr.nom, 'polaires', h.polaires, 'filtrage', h.filtrage, 'changement', h.changement,
        'non_utilisee', h.non_utilisee, 'methode', h.methode, 'languette_ok', h.languette_ok, 'photo', h.photo, 'par', p.nom, 'at', heure_effective(h.at, h.at_client), 'recu_at', h.at, 'correction', correction_de('huiles', h.id), 'rattrapage', h.rattrapage_motif) order by heure_effective(h.at, h.at_client), fr.nom)
      from huiles h join friteuses fr on fr.id = h.friteuse_id join profils p on p.id = h.par where h.site_id = p_site and heure_effective(h.at, h.at_client) >= d and heure_effective(h.at, h.at_client) < f), '[]'),
    'livraisons', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'fournisseur', fo.nom, 't_camion', l.t_camion, 't_frais', l.t_frais, 't_surgele', l.t_surgele, 't_produits', l.t_produits, 'conforme', l.conforme,
        'motifs', l.motifs, 'action', l.action, 'viande', l.viande, 'origine_ok', l.origine_ok, 'photo_bl', l.photo_bl, 'photos_bl_suite', coalesce(to_jsonb(l.photos_bl_suite), '[]'::jsonb), 'produits_refuses', l.produits_refuses, 'photo_nc', l.photo_nc, 'range_at', l.range_at,
        'par', p.nom, 'at', heure_effective(l.at, l.at_client), 'recu_at', l.at, 'correction', correction_de('livraisons', l.id)) order by heure_effective(l.at, l.at_client))
      from livraisons l join fournisseurs fo on fo.id = l.fournisseur_id join profils p on p.id = l.par where l.site_id = p_site and heure_effective(l.at, l.at_client) >= d and heure_effective(l.at, l.at_client) < f), '[]'),
    'produits', coalesce((select jsonb_agg(jsonb_build_object('famille', u.famille, 'service', u.service, 'photo', u.photo, 'par', p.nom, 'at', heure_effective(u.at, u.at_client), 'recu_at', u.at) order by heure_effective(u.at, u.at_client))
      from utilisations u join profils p on p.id = u.par where u.site_id = p_site and heure_effective(u.at, u.at_client) >= d and heure_effective(u.at, u.at_client) < f), '[]'),
    'anomalies', coalesce((select jsonb_agg(jsonb_build_object('titre', a.titre, 'gravite', a.gravite, 'statut', a.statut, 'at', a.cree_at) order by a.cree_at)
      from anomalies a where a.site_id = p_site and a.cree_at >= d and a.cree_at < f), '[]'),
    'nettoyages', coalesce((select jsonb_agg(jsonb_build_object('zone', ne.zone, 'element', ne.element, 'photo', n.photo, 'par', p.nom, 'at', heure_effective(n.at, n.at_client)) order by heure_effective(n.at, n.at_client), ne.ordre)
      from nettoyages_faits n join nettoyage_elements ne on ne.id = n.element_id join profils p on p.id = n.par where n.site_id = p_site and heure_effective(n.at, n.at_client) >= d and heure_effective(n.at, n.at_client) < f), '[]'),
    'minuteurs', coalesce((select jsonb_agg(jsonb_build_object('type', m.type, 'plat', m.plat, 't_debut', m.t_debut, 'debut_at', m.debut_at, 't_fin', m.t_fin, 'fin_at', m.fin_at, 'conforme', m.conforme, 'action', m.action, 'par', p.nom) order by m.debut_at)
      from minuteurs m join profils p on p.id = m.par where m.site_id = p_site and m.debut_at >= d and m.debut_at < f), '[]')
  );
end $$;
revoke execute on function preuves_site(uuid, date) from public, anon, authenticated;

create or replace function preuves_jour(p_site uuid, p_jour date)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not est_siege() then raise exception 'Réservé au siège' using errcode = '42501'; end if;
  return preuves_site(p_site, p_jour);
end $$;

-- Tablette : uniquement son propre site (celui de son compte), et seulement la dernière semaine.
create or replace function saisies_jour(p_jour date)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare v_site uuid := mon_site(); v_auj date := (now() at time zone 'Europe/Paris')::date;
begin
  if v_site is null then raise exception 'Réservé aux tablettes' using errcode = '42501'; end if;
  if p_jour > v_auj or p_jour < v_auj - 7 then raise exception 'Seulement les 7 derniers jours' using errcode = '22023'; end if;
  return preuves_site(v_site, p_jour);
end $$;
revoke execute on function saisies_jour(date) from public, anon;
grant execute on function saisies_jour(date) to authenticated;
