-- Mode contrôle (DDPP, audit interne) : sur la tablette, le chef montre les preuves du PMS sur une période,
-- en lecture seule, et peut en tirer un PDF. Même contenu que les preuves du siège, jour par jour.
-- Période limitée à 93 jours par demande (un trimestre) ; jamais dans le futur ; seulement le site de la tablette.

create or replace function controle_site(p_site uuid, p_debut date, p_fin date)
returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_object('jour', j::date, 'preuves', preuves_site(p_site, j::date)) order by j), '[]')
  from generate_series(p_debut, p_fin, interval '1 day') j;
$$;
revoke execute on function controle_site(uuid, date, date) from public, anon, authenticated;

create or replace function controle_periode(p_debut date, p_fin date)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare v_site uuid := mon_site(); v_auj date := (now() at time zone 'Europe/Paris')::date;
begin
  if v_site is null then raise exception 'Réservé aux tablettes' using errcode = '42501'; end if;
  if p_debut is null or p_fin is null or p_fin < p_debut or p_fin > v_auj then
    raise exception 'Période invalide' using errcode = '22023'; end if;
  if p_fin - p_debut > 92 then raise exception 'Période trop longue : 3 mois au plus' using errcode = '22023'; end if;
  return controle_site(v_site, p_debut, p_fin);
end $$;
revoke execute on function controle_periode(date, date) from public, anon;
grant execute on function controle_periode(date, date) to authenticated;
