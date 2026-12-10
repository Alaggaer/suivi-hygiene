import { useEffect, useMemo, useState } from "react";
import type { Preuves } from "../types";
import { useContexte } from "../contexte";
import { useDocument } from "./AlertesProduit";

/**
 * Espace PMS · Saisies de l'équipe (retour du pilote de Plaisir) : le chef relit ce que son équipe a saisi,
 * jour par jour sur la dernière semaine. Lecture seule : une erreur se signale, la correction reste au siège.
 */
const JOURS_MAX = 7;
const PARIS = { timeZone: "Europe/Paris" } as const;
const jourIso = (decalage: number) => new Date(Date.now() - decalage * 86_400_000).toLocaleDateString("sv-SE", PARIS);
const heure = (d: string) => new Date(d).toLocaleTimeString("fr-FR", { ...PARIS, hour: "2-digit", minute: "2-digit" });
const deg = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("fr-FR")} °C`;
const LIB_JOUR = (d: number) => d === 0 ? "Aujourd'hui" : d === 1 ? "Hier"
  : new Date(`${jourIso(d)}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

export interface Ligne { at: string; quoi: string; detail: string; valeur?: string; bad?: boolean; enCours?: boolean; par: string; photo?: string | null; note?: string | null }

export function journal(p: Preuves): Ligne[] {
  const l: Ligne[] = [];
  for (const r of p.releves) {
    const v = r.correction ? r.correction.valeur : r.valeur;
    l.push({ at: r.at, quoi: "Température", detail: r.enceinte, valeur: v === null ? "annulé" : deg(v), bad: v !== null && v > r.t_max, par: r.par,
      note: [r.action, r.correction && `corrigé par le siège : ${r.correction.motif}`].filter(Boolean).join(" · ") || null });
  }
  for (const h of p.huiles) {
    const v = h.correction ? h.correction.valeur : h.polaires, lang = h.methode === "languette";
    l.push({ at: h.at, quoi: "Huile", detail: h.friteuse, par: h.par, photo: h.photo,
      valeur: h.non_utilisee ? "non utilisée" : lang ? (h.languette_ok ? "languette bonne" : "languette : à changer") : v === null ? "—" : `${v.toLocaleString("fr-FR")} %`,
      bad: !h.non_utilisee && (lang ? h.languette_ok === false : (v ?? 0) >= 25),
      note: [h.filtrage && "filtrée", h.changement && "huile changée"].filter(Boolean).join(" · ") || null });
  }
  for (const v of p.livraisons) {
    l.push({ at: v.at, quoi: "Livraison", detail: v.fournisseur, valeur: v.conforme ? "conforme" : "non conforme", bad: !v.conforme, par: v.par, photo: v.photo_bl,
      note: [`camion ${deg(v.t_camion)}`, !v.conforme && (v.motifs ?? []).join(", "), v.produits_refuses && `refusé : ${v.produits_refuses}`].filter(Boolean).join(" · ") });
  }
  for (const u of p.produits) l.push({ at: u.at, quoi: "Traçabilité", detail: `${u.famille} · ${u.service}`, par: u.par, photo: u.photo });
  for (const n of p.nettoyages ?? []) l.push({ at: n.at, quoi: "Nettoyage", detail: `${n.zone} · ${n.element}`, par: n.par, photo: n.photo });
  for (const m of p.minuteurs ?? []) {
    l.push({ at: m.debut_at, quoi: m.type === "refroidissement" ? "Refroidissement" : "Remise en température", detail: m.plat, par: m.par,
      valeur: m.t_fin === null ? `${deg(m.t_debut)} · en cours` : `${deg(m.t_debut)} → ${deg(m.t_fin)}`, bad: m.conforme === false, enCours: m.t_fin === null,
      note: [m.fin_at && `fini à ${heure(m.fin_at)}`, m.action].filter(Boolean).join(" · ") || null });
  }
  return l.sort((a, b) => b.at.localeCompare(a.at));   // le plus récent en haut
}

/** Retour de Plaisir : une rubrique par type de saisie, comme les chapitres du classeur (plus simple à vérifier, Eurofins compris). */
export const CATEGORIES: { cle: string; titre: string; quoi: string[] }[] = [
  { cle: "temp", titre: "Températures", quoi: ["Température"] },
  { cle: "recep", titre: "Réceptions", quoi: ["Livraison"] },
  { cle: "traca", titre: "Traçabilité", quoi: ["Traçabilité"] },
  { cle: "huile", titre: "Huile", quoi: ["Huile"] },
  { cle: "cuisson", titre: "Refroidissement et remise en T°", quoi: ["Refroidissement", "Remise en température"] },
  { cle: "nett", titre: "Nettoyage", quoi: ["Nettoyage"] },
];

export function SaisiesEquipe({ onRetour }: { onRetour: () => void }) {
  const { api } = useContexte();
  const doc = useDocument(api);
  const [decalage, setDecalage] = useState(0);
  const [p, setP] = useState<Preuves | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [qui, setQui] = useState<string | null>(null);
  const [cat, setCat] = useState<string | null>(null);

  useEffect(() => {
    let fini = false;
    setP(null); setErreur(null);
    api.saisiesJour(jourIso(decalage)).then((r) => { if (!fini) setP(r); })
      .catch(() => { if (!fini) setErreur("Saisies indisponibles sans réseau. Reconnectez la tablette puis réessayez."); });
    return () => { fini = true; };
  }, [api, decalage]);

  const lignes = useMemo(() => (p ? journal(p) : []), [p]);
  const personnes = useMemo(() => {
    const c = new Map<string, number>();
    lignes.forEach((x) => c.set(x.par, (c.get(x.par) ?? 0) + 1));
    return [...c.entries()].sort((a, b) => b[1] - a[1]);
  }, [lignes]);
  const vues = qui ? lignes.filter((x) => x.par === qui) : lignes;
  const rubriques = CATEGORIES.map((c) => {
    const l = vues.filter((x) => c.quoi.includes(x.quoi)).sort((a, b) => a.at.localeCompare(b.at));   // dans l'ordre de la journée
    return { ...c, lignes: l, ecarts: l.filter((x) => x.bad).length };
  });
  const affichees = cat ? rubriques.filter((r) => r.cle === cat) : rubriques;
  const maintenant = new Date();
  const oubliees = p?.taches.filter((t) => !t.faite_at && new Date(t.echeance) < maintenant) ?? [];
  const enRetard = p?.taches.filter((t) => t.faite_at && new Date(t.faite_at) > new Date(t.echeance)) ?? [];
  const aVenir = p?.taches.filter((t) => !t.faite_at && new Date(t.echeance) >= maintenant).length ?? 0;
  const ecarts = lignes.filter((x) => x.bad).length;

  return (
    <div className="screen">
      <button className="back" onClick={onRetour}>← Espace PMS</button>
      <h1>Saisies de l'équipe</h1>
      <div className="se-jours">
        <button className="opt" aria-label="Jour précédent" disabled={decalage >= JOURS_MAX} onClick={() => { setDecalage(decalage + 1); setQui(null); }}>‹</button>
        <b>{LIB_JOUR(decalage)}</b>
        <button className="opt" aria-label="Jour suivant" disabled={decalage === 0} onClick={() => { setDecalage(decalage - 1); setQui(null); }}>›</button>
      </div>
      <doc.Visionneuse />
      {erreur && <p className="pill bad">{erreur}</p>}
      {!p && !erreur && <p className="hint">Chargement…</p>}
      {p && (
        <>
          <section className="card se-resume">
            <span><b>{p.taches.filter((t) => t.faite_at).length}</b> tâches faites sur {p.taches.length}{aVenir > 0 && <span className="hint"> · {aVenir} à venir</span>}</span>
            <span><b>{lignes.length}</b> saisies</span>
            <span className={ecarts ? "t-bad" : ""}><b>{ecarts}</b> hors norme</span>
          </section>
          {oubliees.length > 0 && (
            <section className="card se-oubli">
              <b>Pas faites</b>
              <ul>{oubliees.map((t, i) => <li key={i}>{t.titre} <span className="hint">· prévue à {heure(t.echeance)}</span></li>)}</ul>
            </section>
          )}
          {enRetard.length > 0 && (
            <p className="hint se-retard">Faites en retard : {enRetard.map((t) => `${t.titre} (${heure(t.faite_at!)}, ${t.par ?? "?"})`).join(" · ")}</p>
          )}
          {personnes.length > 1 && (
            <div className="opts se-qui">
              <button className={`opt ${qui === null ? "sel" : ""}`} onClick={() => setQui(null)}>Tout le monde</button>
              {personnes.map(([nom, n]) => <button key={nom} className={`opt ${qui === nom ? "sel" : ""}`} onClick={() => setQui(nom)}>{nom} · {n}</button>)}
            </div>
          )}
          <div className="opts se-cats" role="tablist" aria-label="Rubriques">
            <button className={`opt ${cat === null ? "sel" : ""}`} onClick={() => setCat(null)}>Toutes · {vues.length}</button>
            {rubriques.map((r) => (
              <button key={r.cle} className={`opt ${cat === r.cle ? "sel" : ""}`} onClick={() => setCat(r.cle)}>
                {r.titre} · {r.lignes.length}{r.ecarts > 0 && <span className="se-cat-ecart" aria-label={`${r.ecarts} hors norme`}>{r.ecarts}</span>}
              </button>
            ))}
          </div>
          {affichees.map((r) => (
            <section key={r.cle} className="card se-rubrique">
              <h3>{r.titre} <span className="hint">· {r.lignes.length} saisie(s){r.ecarts ? "" : r.lignes.length ? " · aucun écart" : ""}</span>
                {r.ecarts > 0 && <span className="pill bad">{r.ecarts} hors norme</span>}</h3>
              {!r.lignes.length ? <p className="hint">Aucune saisie ce jour-là.</p> : (
                <ol className="se-journal">
                  {r.lignes.map((x, i) => (
                    <li key={i} className={x.bad ? "bad" : x.enCours ? "encours" : ""}>
                      <span className="num hint">{heure(x.at)}</span>
                      <span className="se-txt">
                        {r.quoi.length > 1 && <><b>{x.quoi}</b> · </>}<b>{x.detail}</b>
                        <br /><span className="hint">{x.par}{x.note ? ` · ${x.note}` : ""}</span>
                      </span>
                      {x.valeur && <span className={`se-val ${x.bad ? "t-bad" : ""}`}>{x.valeur}</span>}
                      {x.photo && <button className="opt se-photo" onClick={() => doc.ouvrir(x.photo!, "image/webp")}>Photo</button>}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          ))}
          {p.anomalies.length > 0 && (
            <section className="card">
              <b>Signalements du jour</b>
              <ul>{p.anomalies.map((a, i) => <li key={i}>{heure(a.at)} · {a.titre} <span className={`pill ${a.gravite === "critique" ? "bad" : "warn"}`}>{a.gravite}</span></li>)}</ul>
            </section>
          )}
          <p className="hint">Une erreur dans une saisie ? Faites « Signaler » depuis l'accueil : seul le siège peut corriger, pour garder la traçabilité.</p>
        </>
      )}
    </div>
  );
}
