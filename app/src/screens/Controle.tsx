import { useState } from "react";
import type { ActionPlan, AppareilMesure, ClasseurSite, ControleSite, EtatVisites } from "../types";
import { useContexte } from "../contexte";
import { ETAT_CONTROLE } from "../logique";
import { bilan, type Bilan, type LigneJour } from "../controle";
import { useDocument } from "./AlertesProduit";

/**
 * Espace PMS · Contrôle (DDPP, audit interne) : le chef montre les preuves du PMS sur une période, chapitre par chapitre,
 * les écarts d'abord, et peut en tirer un PDF. Lecture seule. Les corrections et saisies tardives sont montrées telles quelles :
 * c'est ce qui rend un registre numérique crédible.
 */
const PARIS = { timeZone: "Europe/Paris" } as const;
const jourIso = (decalage: number) => new Date(Date.now() - decalage * 86_400_000).toLocaleDateString("sv-SE", PARIS);
const dateLongue = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const dateCourte = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
const heure = (d: string) => new Date(d).toLocaleTimeString("fr-FR", { ...PARIS, hour: "2-digit", minute: "2-digit" });
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)} %` : "—");
const MAX_JOURS = 93;
const PRESETS = [{ lib: "7 derniers jours", j: 7 }, { lib: "30 derniers jours", j: 30 }, { lib: "3 derniers mois", j: MAX_JOURS }];
const Etat = ({ e }: { e: string }) => <span className={`pill ${ETAT_CONTROLE[e]?.classe ?? "none"}`}>{ETAT_CONTROLE[e]?.libelle ?? e}</span>;

interface Pms { actions: ActionPlan[]; controles: ControleSite[]; sondes: AppareilMesure[]; visites: EtatVisites; classeur: ClasseurSite }

export function Controle({ pms, onRetour }: { pms: Pms; onRetour: () => void }) {
  const { api, site } = useContexte();
  const doc = useDocument(api);
  const [debut, setDebut] = useState(jourIso(29));
  const [fin, setFin] = useState(jourIso(0));
  const [b, setB] = useState<Bilan | null>(null);
  const [periode, setPeriode] = useState<{ debut: string; fin: string } | null>(null);
  const [charge, setCharge] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [tout, setTout] = useState<Record<string, boolean>>({});
  const [complet, setComplet] = useState(false);

  const nbJours = Math.round((new Date(`${fin}T12:00:00`).getTime() - new Date(`${debut}T12:00:00`).getTime()) / 86_400_000) + 1;
  const invalide = !debut || !fin || fin > jourIso(0) || nbJours < 1 ? "Période invalide." : nbJours > MAX_JOURS ? "3 mois au plus : affichez la période en plusieurs fois." : null;

  async function afficher(d = debut, f = fin) {
    setCharge(true); setErreur(null); setB(null); setTout({});
    try {
      setB(bilan(await api.controlePeriode(d, f)));
      setPeriode({ debut: d, fin: f });
    } catch {
      setErreur("Impossible d'afficher la période sans réseau. Reconnectez la tablette puis réessayez.");
    } finally { setCharge(false); }
  }
  const preset = (j: number) => { const d = jourIso(j - 1), f = jourIso(0); setDebut(d); setFin(f); afficher(d, f); };
  const imprimer = (avecTout: boolean) => { setComplet(avecTout); window.setTimeout(() => window.print(), 100); };

  const dansPeriode = (d: string | null | undefined) => !!d && !!periode && d.slice(0, 10) >= periode.debut && d.slice(0, 10) <= periode.fin;
  const visites = pms.visites.visites.filter((v) => dansPeriode(v.date_visite));
  const actionsPeriode = pms.actions.filter((a) => a.statut !== "verifiee" || dansPeriode(a.verifiee_at) || dansPeriode(a.cree_at));
  const manquants = pms.classeur.attendus.filter((a) => !a.present);
  const docsRetard = pms.classeur.documents.filter((d) => d.etat === "retard");
  const ecartsTotal = b ? b.chapitres.reduce((n, c) => n + c.ecarts.length, 0) : 0;

  return (
    <div className="screen controle">
      <button className="back ecran-seul" onClick={onRetour}>← Espace PMS</button>
      <h1 className="ecran-seul">Contrôle</h1>
      <p className="hint ecran-seul">Pour un contrôle officiel (DDPP) ou un audit : les preuves du plan de maîtrise sanitaire sur la période choisie, en lecture seule.</p>

      <section className="card ecran-seul ctl-periode">
        <div className="opts">{PRESETS.map((p) => <button key={p.j} className="opt" disabled={charge} onClick={() => preset(p.j)}>{p.lib}</button>)}</div>
        <div className="ctl-dates">
          <label>Du <input type="date" className="champ" value={debut} max={fin} onChange={(e) => setDebut(e.target.value)} /></label>
          <label>au <input type="date" className="champ" value={fin} max={jourIso(0)} onChange={(e) => setFin(e.target.value)} /></label>
          <button className="opt sel" disabled={!!invalide || charge} onClick={() => afficher()}>Afficher</button>
        </div>
        {invalide && <p className="pill warn">{invalide}</p>}
      </section>
      <doc.Visionneuse />
      {charge && <p className="hint">Chargement de la période…</p>}
      {erreur && <p className="pill bad">{erreur}</p>}

      {b && periode && (
        <>
          <div className="ctl-entete">
            <h2>Plan de maîtrise sanitaire · {site.nom}</h2>
            <p>Du {dateLongue(periode.debut)} au {dateLongue(periode.fin)} ({b.jours} jours) · édité le {dateLongue(jourIso(0))} à {heure(new Date().toISOString())}</p>
          </div>
          <div className="opts ecran-seul ctl-pdf">
            <button className="opt" onClick={() => imprimer(false)}>PDF : écarts seulement</button>
            <button className="opt" onClick={() => imprimer(true)}>PDF : toutes les saisies</button>
          </div>

          <section className="card ctl-synthese">
            <h3>Synthèse</h3>
            <div className="ctl-chiffres">
              <span><b>{pct(b.taches.faites, b.taches.prevues)}</b> des tâches faites ({b.taches.faites}/{b.taches.prevues})</span>
              <span><b>{pct(b.taches.aLHeure, b.taches.faites)}</b> faites à l'heure</span>
              <span className={ecartsTotal ? "t-bad" : ""}><b>{ecartsTotal}</b> écart(s) relevé(s)</span>
              <span><b>{actionsPeriode.filter((a) => a.statut !== "verifiee").length}</b> action(s) corrective(s) en cours</span>
              <span><b>{b.modifications.length}</b> modification(s) tracée(s)</span>
            </div>
          </section>

          {b.chapitres.map((c) => {
            const ouvert = complet || tout[c.titre];
            return (
              <section key={c.titre} className="card ctl-chap">
                <h3>{c.titre}</h3>
                <p className="hint">{c.lignes.length} saisie(s){c.precision ? ` · ${c.precision}` : ""} · <span className={c.ecarts.length ? "t-bad" : "t-ok"}>{c.ecarts.length ? `${c.ecarts.length} écart(s)` : "aucun écart"}</span></p>
                {c.ecarts.length > 0 && <Lignes lignes={c.ecarts} ouvrir={(p) => doc.ouvrir(p, "image/webp")} />}
                {c.lignes.length > 0 && (
                  <>
                    <button className="lien ecran-seul" onClick={() => setTout({ ...tout, [c.titre]: !tout[c.titre] })}>{tout[c.titre] ? "Masquer" : "Voir"} toutes les saisies ({c.lignes.length})</button>
                    {ouvert && <div className={complet && !tout[c.titre] ? "imprime-seul" : ""}><Lignes lignes={c.lignes} ouvrir={(p) => doc.ouvrir(p, "image/webp")} /></div>}
                  </>
                )}
              </section>
            );
          })}

          <section className="card ctl-chap">
            <h3>Tâches non faites</h3>
            {!b.taches.nonFaites.length ? <p className="hint t-ok">Toutes les tâches prévues ont été faites.</p> : (
              <ul className="ctl-liste">{b.taches.nonFaites.map((t, i) => <li key={i}><span className="num">{dateCourte(t.jour)}</span> {t.titre} <span className="hint">· prévue à {heure(t.echeance)}</span></li>)}</ul>
            )}
          </section>

          <section className="card ctl-chap">
            <h3>Non-conformités et actions correctives</h3>
            {!b.anomalies.length && !actionsPeriode.length ? <p className="hint">Aucune sur la période.</p> : (
              <ul className="ctl-liste">
                {b.anomalies.map((a, i) => <li key={`a${i}`}><span className="num">{dateCourte(a.jour)}</span> {a.titre} <span className={`pill ${a.gravite === "critique" ? "bad" : "warn"}`}>{a.gravite}</span> <span className="hint">· {a.statut}</span></li>)}
                {actionsPeriode.map((a) => (
                  <li key={a.id}><span className="num">{dateCourte(a.cree_at)}</span> <b>Action :</b> {a.titre}
                    <span className="hint"> · {a.statut === "verifiee" ? `vérifiée le ${dateCourte(a.verifiee_at!)}` : a.statut === "traitee" ? `traitée le ${dateCourte(a.traitee_at!)}, à vérifier` : a.echeance ? `prévue pour le ${dateCourte(a.echeance)}` : "ouverte"}{a.action_prevue ? ` · ${a.action_prevue}` : ""}</span></li>
                ))}
              </ul>
            )}
          </section>

          {(["nuisibles", "entretien"] as const).map((r) => (
            <section key={r} className="card ctl-chap">
              <h3>{r === "nuisibles" ? "Lutte contre les nuisibles" : "Entretien des locaux et équipements"}</h3>
              <ul className="ctl-liste">{pms.controles.filter((c) => c.rubrique === r).map((c) => (
                <li key={c.id}>{c.titre} <Etat e={c.etat} /> <span className="hint">· {c.dernier ? `dernier le ${dateCourte(c.dernier.date)}${c.dernier.prestataire ? ` (${c.dernier.prestataire})` : ""}${c.dernier.conforme ? "" : " · non conforme"}` : "jamais fait"}</span>
                  {c.dernier?.document && <button className="lien ecran-seul" onClick={() => doc.ouvrir(c.dernier!.document!, "application/pdf")}>rapport</button>}</li>
              ))}</ul>
            </section>
          ))}

          <section className="card ctl-chap">
            <h3>Thermomètres, sondes et testeur d'huile</h3>
            {!pms.sondes.length && <p className="t-bad">Aucun appareil de mesure enregistré : vérification annuelle non prouvée.</p>}
            <ul className="ctl-liste">{pms.sondes.map((s) => (
              <li key={s.id}>{s.nom}{s.type === "testeur_huile" ? " (testeur d'huile)" : ""}{s.numero ? ` (n° ${s.numero})` : ""} <Etat e={s.hors_service ? "hors_service" : s.etat} /> <span className="hint">· {s.dernier ? `vérifiée le ${dateCourte(s.dernier.date)}${s.dernier.conforme ? "" : " · non conforme"}` : "jamais vérifiée"}</span></li>
            ))}</ul>
          </section>

          <section className="card ctl-chap">
            <h3>Visites et analyses</h3>
            <p className="hint">Dernière visite Eurofins : {pms.visites.derniere_eurofins ? dateCourte(pms.visites.derniere_eurofins) : "aucune"} <Etat e={pms.visites.etat_eurofins} /></p>
            {!visites.length ? <p className="hint">Aucune visite sur la période.</p> : (
              <ul className="ctl-liste">{visites.map((v) => (
                <li key={v.id}><span className="num">{dateCourte(v.date_visite)}</span> {v.organisme ?? v.type}{v.note !== null ? ` · note ${v.note}` : ""}
                  {v.analyses.length > 0 && <span className="hint"> · analyses : {v.analyses.map((a) => `${a.objet} ${a.resultat.replace("_", " ")}`).join(", ")}</span>}
                  {v.rapport && <button className="lien ecran-seul" onClick={() => doc.ouvrir(v.rapport!, v.rapport!.endsWith(".pdf") ? "application/pdf" : "image/webp")}>rapport</button>}</li>
              ))}</ul>
            )}
          </section>

          <section className="card ctl-chap">
            <h3>Documents du PMS</h3>
            <p className="hint">{pms.classeur.attendus.length - manquants.length} document(s) attendu(s) sur {pms.classeur.attendus.length} présents{docsRetard.length ? ` · ${docsRetard.length} expiré(s)` : ""}.</p>
            {(manquants.length > 0 || docsRetard.length > 0) && (
              <ul className="ctl-liste">
                {manquants.map((a) => <li key={a.cle} className="t-bad">Manquant : {a.libelle}</li>)}
                {docsRetard.map((d) => <li key={d.id} className="t-bad">Expiré : {d.titre}{d.expire_le ? ` (le ${dateCourte(d.expire_le)})` : ""}</li>)}
              </ul>
            )}
          </section>

          <section className="card ctl-chap">
            <h3>Traçabilité des modifications</h3>
            <p className="hint">Aucune saisie ne peut être modifiée depuis la tablette. Les corrections sont faites par le siège, avec un motif, et restent visibles ici, comme les saisies arrivées en retard.</p>
            {!b.modifications.length ? <p className="hint">Aucune modification sur la période.</p> : (
              <ul className="ctl-liste">{b.modifications.map((m, i) => <li key={i}><span className="num">{dateCourte(m.jour)} {heure(m.at)}</span> {m.quoi} : {m.texte}</li>)}</ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function Lignes({ lignes, ouvrir }: { lignes: LigneJour[]; ouvrir: (photo: string) => void }) {
  return (
    <table className="ctl-table">
      <tbody>
        {lignes.map((x, i) => (
          <tr key={i} className={x.bad ? "bad" : ""}>
            <td className="num">{dateCourte(x.jour)} {heure(x.at)}</td>
            <td><b>{x.detail}</b>{x.note ? <><br /><span className="hint">{x.note}</span></> : null}</td>
            <td className={`num ${x.bad ? "t-bad" : ""}`}>{x.valeur ?? ""}</td>
            <td className="hint">{x.par}</td>
            <td className="ecran-seul">{x.photo && <button className="lien" onClick={() => ouvrir(x.photo!)}>photo</button>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
