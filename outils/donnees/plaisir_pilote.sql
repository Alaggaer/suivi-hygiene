begin;
-- Restaurant pilote : Plaisir (déc. 2026), d'après les exports de l'ancien système (novembre 2026).
-- Données, pas schéma : appliqué une fois en production. Rejouable sans doublon.
do $$
declare s uuid;
begin
  select id into s from sites where nom = 'PLAISIR';
  if s is null then
    insert into sites (nom, ville, ouverture, service_soir) values ('PLAISIR', 'PLAISIR', '11:00', '18:30') returning id into s;
  end if;

  -- 12 enceintes (mêmes noms que sur les capteurs) : frigos 0/+4 °C, congélateurs −18 °C
  insert into enceintes (site_id, nom, t_max, ordre)
  select s, e.nom, e.t_max, e.ordre from (values
    ('Chambre froide positive', 4.0, 1), ('Chambre froide négative', -18.0, 2),
    ('3 portes froid 1', 4.0, 3), ('3 portes froid 2', 4.0, 4), ('3 portes chaud', 4.0, 5),
    ('Armoire froide', 4.0, 6), ('Armoire chaud', 4.0, 7), ('Saladette chaud', 4.0, 8), ('Frigo plancha', 4.0, 9),
    ('Frigo desserts', 4.0, 10), ('Congélateur à glace', -18.0, 11), ('Congélateur tapas', -18.0, 12)
  ) e(nom, t_max, ordre)
  where not exists (select 1 from enceintes x where x.site_id = s and x.nom = e.nom);

  -- 3 friteuses (volume à confirmer dans Gestion)
  insert into friteuses (site_id, nom, litres)
  select s, f.nom, 15 from (values ('Friteuse gauche'), ('Friteuse milieu'), ('Friteuse droite')) f(nom)
  where not exists (select 1 from friteuses x where x.site_id = s and x.nom = f.nom);

  -- Tâches du jour : relevés avant chaque service, contrôle de l'huile le matin (ajustables dans Gestion)
  insert into taches_modeles (site_id, type, titre, heure_limite)
  select s, t.type::type_tache, t.titre, t.heure::time from (values
    ('releves', 'Relevé températures du matin', '11:00'), ('releves', 'Relevé températures du soir', '18:30'),
    ('huile', 'Contrôle de l''huile', '11:00')
  ) t(type, titre, heure)
  where not exists (select 1 from taches_modeles x where x.site_id = s and x.titre = t.titre);
end $$;

-- Plan de nettoyage du groupe (commun à tous les restaurants), d'après celui en place à Plaisir :
-- tout est fait chaque soir à la fermeture, sauf le congélateur à glaces (chaque semaine) et l'épicerie (chaque mois).
-- L'ancien plan d'exemple est désactivé (pas supprimé : ses enregistrements restent).
create temp table plan_groupe (zone text, element text, frequence text, jour smallint, ordre int) on commit drop;
insert into plan_groupe values
  ('Cuisine', 'Plan de travail', 'jour', null::smallint, 10), ('Cuisine', 'Plancha', 'jour', null, 11), ('Cuisine', 'Friteuse', 'jour', null, 12),
  ('Cuisine', 'Four accéléré', 'jour', null, 13), ('Cuisine', 'Four vapeur', 'jour', null, 14), ('Cuisine', 'Clamshell', 'jour', null, 15),
  ('Cuisine', 'Saladette', 'jour', null, 16), ('Cuisine', 'Bain-marie', 'jour', null, 17), ('Cuisine', 'Conservateur à tapas', 'jour', null, 18),
  ('Cuisine', 'Convoyeur à pain', 'jour', null, 19), ('Cuisine', 'Hotte', 'jour', null, 20), ('Cuisine', 'Grille de hotte', 'jour', null, 21),
  ('Cuisine', 'Poubelle de cuisine', 'jour', null, 22), ('Cuisine', 'Murs', 'jour', null, 23), ('Cuisine', 'Sol', 'jour', null, 24), ('Cuisine', 'Siphon', 'jour', null, 25),
  ('Poste dessert', 'Machine à chantilly', 'jour', null, 30), ('Poste dessert', 'Machine à sundae', 'jour', null, 31), ('Poste dessert', 'Poubelle', 'jour', null, 32),
  ('Poste dessert', 'Congélateur à glaces', 'semaine', 1, 33),
  ('Légumerie', 'Plan de travail', 'jour', null, 40), ('Légumerie', 'Bac à légumes', 'jour', null, 41),
  ('Plonge', 'Bac à plonge', 'jour', null, 50), ('Plonge', 'Lavage de la machine à vaisselle', 'jour', null, 51), ('Plonge', 'Lave-verres', 'jour', null, 52),
  ('Plonge', 'Lave-mains', 'jour', null, 53), ('Plonge', 'Centrale de désinfection', 'jour', null, 54), ('Plonge', 'Siphon', 'jour', null, 55),
  ('Plonge', 'Murs', 'jour', null, 56), ('Plonge', 'Sol', 'jour', null, 57),
  ('Chambre froide positive', 'Étagères', 'jour', null, 60), ('Chambre froide positive', 'Murs', 'jour', null, 61),
  ('Chambre froide positive', 'Sol', 'jour', null, 62), ('Chambre froide positive', 'Système d''ouverture', 'jour', null, 63),
  ('Chambre froide négative', 'Étagères', 'jour', null, 70), ('Chambre froide négative', 'Murs', 'jour', null, 71), ('Chambre froide négative', 'Porte', 'jour', null, 72),
  ('Chambre froide négative', 'Sol', 'jour', null, 73), ('Chambre froide négative', 'Système d''ouverture', 'jour', null, 74),
  ('Salle de jeu enfants', 'Nettoyage de la salle de jeu', 'jour', null, 80),
  ('Vestiaire femmes', 'WC', 'jour', null, 90), ('Vestiaire femmes', 'Sol', 'jour', null, 91),
  ('Vestiaire hommes', 'WC', 'jour', null, 92), ('Vestiaire hommes', 'Sol', 'jour', null, 93),
  ('Épicerie', 'Murs', 'mois', 1, 100), ('Épicerie', 'Sol', 'mois', 1, 101)
;
update nettoyage_elements n set actif = false
where n.actif and not exists (select 1 from plan_groupe p where p.zone = n.zone and p.element = n.element);
insert into nettoyage_elements (zone, element, frequence, jour, heure_limite, ordre)
select p.zone, p.element, p.frequence, p.jour, '23:00', p.ordre from plan_groupe p
where not exists (select 1 from nettoyage_elements x where x.actif and x.zone = p.zone and x.element = p.element);

-- Tâches d'aujourd'hui pour Plaisir (les suivantes sont créées chaque nuit)
select generer_taches((now() at time zone 'Europe/Paris')::date);
commit;
