-- Retour d'Eurofins (contrôle de Plaisir) : la vérification annuelle doit couvrir les thermomètres ET le testeur d'huile.
-- Le testeur d'huile se vérifie avec une huile de référence (valeur de TPM indiquée sur le flacon), tolérance ± 2 points,
-- ou par un certificat du fabricant. Mêmes suites qu'une sonde : hors tolérance → hors service + action.

alter table appareils_mesure drop constraint appareils_mesure_type_check;
alter table appareils_mesure add constraint appareils_mesure_type_check
  check (type in ('sonde', 'infrarouge', 'enregistreur', 'testeur_huile', 'autre'));
alter table verifications_mesure drop constraint verifications_mesure_methode_check;
alter table verifications_mesure add constraint verifications_mesure_methode_check
  check (methode in ('glace', 'ebullition', 'huile_reference', 'certificat'));
alter table verifications_mesure add column if not exists reference numeric(4,1);

create or replace function verifier_mesure() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_type text;
begin
  select type into v_type from appareils_mesure where id = new.appareil_id and site_id = new.site_id;
  if v_type is null then raise exception 'Appareil inconnu pour ce restaurant' using errcode = '23503'; end if;
  if new.photo is null and new.document is null then raise exception 'Photo obligatoire (appareil dans le bain, ou certificat)' using errcode = '23514'; end if;
  if (v_type = 'testeur_huile' and new.methode in ('glace', 'ebullition')) or (v_type <> 'testeur_huile' and new.methode = 'huile_reference') then
    raise exception 'Méthode de vérification inadaptée à cet appareil' using errcode = '22023';
  end if;
  if new.methode = 'glace' then
    if new.valeur is null or new.valeur not between -20 and 20 then raise exception 'Valeur lue impossible' using errcode = '22023'; end if;
    new.conforme := abs(new.valeur) < 1;   -- classeur du groupe : conforme entre −1 et +1 °C (exclus)
  elsif new.methode = 'ebullition' then
    if new.valeur is null or new.valeur not between 80 and 120 then raise exception 'Valeur lue impossible' using errcode = '22023'; end if;
    new.conforme := abs(new.valeur - 100) <= 1;
  elsif new.methode = 'huile_reference' then
    if new.reference is null or new.reference not between 1 and 40 then raise exception 'Valeur de référence impossible (indiquée sur le flacon)' using errcode = '22023'; end if;
    if new.valeur is null or new.valeur not between 0 and 50 then raise exception 'Valeur lue impossible' using errcode = '22023'; end if;
    new.conforme := abs(new.valeur - new.reference) <= 2;
  end if;
  return new;
end $$;

create or replace function suite_verification_mesure() returns trigger
language plpgsql security definer set search_path = public as $$
declare a appareils_mesure;
begin
  update appareils_mesure set hors_service = not new.conforme where id = new.appareil_id returning * into a;
  if not new.conforme then
    insert into anomalies (site_id, source, ref_id, categorie, gravite, titre, photo, cree_par)
    values (new.site_id, 'metrologie', new.id, 'Métrologie', 'majeure',
            'Appareil hors tolérance : ' || a.nom || case new.methode when 'glace' then ' (lu ' || new.valeur || ' °C au lieu de 0)'
              when 'ebullition' then ' (lu ' || new.valeur || ' °C au lieu de 100)'
              when 'huile_reference' then ' (lu ' || new.valeur || ' % au lieu de ' || new.reference || ' %)' else ' (certificat)' end,
            new.photo, new.par);
  end if;
  return null;
end $$;

create or replace function etat_metrologie(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_auj date := (now() at time zone 'Europe/Paris')::date;
begin
  if not (est_siege() or p_site = mon_site()) then raise exception 'Accès refusé' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.id, 'nom', a.nom, 'type', a.type, 'numero', a.numero, 'hors_service', a.hors_service,
      'dernier', case when v.id is null then null else jsonb_build_object('date', (v.at at time zone 'Europe/Paris')::date, 'methode', v.methode,
        'valeur', v.valeur, 'reference', v.reference, 'conforme', v.conforme, 'photo', v.photo, 'document', v.document, 'par', p.nom) end,
      'prochaine', ((v.at at time zone 'Europe/Paris')::date + interval '12 months')::date,
      'etat', case when a.hors_service then 'hors_service' when v.id is null then 'jamais'
                   when ((v.at at time zone 'Europe/Paris')::date + interval '12 months')::date < v_auj then 'retard'
                   when ((v.at at time zone 'Europe/Paris')::date + interval '12 months')::date <= v_auj + 30 then 'bientot'
                   else 'a_jour' end)
    order by a.type = 'testeur_huile', a.nom)
    from appareils_mesure a
    left join lateral (select * from verifications_mesure x where x.appareil_id = a.id order by x.at desc limit 1) v on true
    left join profils p on p.id = v.par
    where a.site_id = p_site and a.actif), '[]'::jsonb);
end $$;
