-- Huile : test à la languette (bandelette comparée au nuancier, avec photo), pratique en place à Plaisir,
-- en plus du testeur de polarité (%). Une languette « à changer » impose le changement, comme un % trop élevé.
alter table huiles add column if not exists methode text not null default 'sonde' check (methode in ('sonde', 'languette'));
alter table huiles add column if not exists languette_ok boolean;
alter table huiles add column if not exists photo text;
do $$ begin
  alter table huiles add constraint languette_coherente
    check (methode = 'sonde' and languette_ok is null or methode = 'languette' and polaires is null and (languette_ok is not null or non_utilisee));
exception when duplicate_object then null; end $$;

create or replace function preuves_jour(p_site uuid, p_jour date)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare d timestamptz := (p_jour::timestamp at time zone 'Europe/Paris'); f timestamptz := ((p_jour + 1)::timestamp at time zone 'Europe/Paris');
begin
  if not est_siege() then raise exception 'Réservé au siège' using errcode = '42501'; end if;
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
      from anomalies a where a.site_id = p_site and a.cree_at >= d and a.cree_at < f), '[]')
  );
end $$;
