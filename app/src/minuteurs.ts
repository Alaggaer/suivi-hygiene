import { useCallback, useEffect, useState } from "react";
import type { MinuteurDistant } from "./types";

/**
 * Minuteurs en cours, gardés sur la tablette (ils survivent à un rechargement de la page ou à un changement d'utilisateur).
 * Semaine 2 : rangement des livraisons. Semaine 3 : refroidissement et remise en température.
 */
export interface Minuteur {
  id: string;
  type: "rangement" | "refroidissement" | "remise_temperature";
  libelle: string;
  debut: number;        // ms
  duree: number;        // ms
  alerte: number;       // ms écoulées avant l'alerte « bientôt » (heure limite proche)
  sonnerie?: number;    // ms écoulées avant la sonnerie « c'est prêt, prenez la température » (choisie au lancement)
  ref?: string;         // id de la livraison, du plat…
  donnees?: Record<string, unknown>;
  vuServeur?: boolean;  // déjà présent sur le serveur : s'il en disparaît, c'est qu'un autre appareil l'a terminé
}
export type EtatMinuteur = "encours" | "pret" | "alerte" | "depasse";
export function etatMinuteur(m: Minuteur, maintenant: number): EtatMinuteur {
  const e = maintenant - m.debut;
  if (e > m.duree) return "depasse";
  if (e >= m.alerte) return "alerte";
  return m.sonnerie !== undefined && e >= m.sonnerie ? "pret" : "encours";
}

const CLE = "suivi-hygiene:minuteurs";
const CLE_TERMINES = "suivi-hygiene:minuteurs-termines";
const GARDE_TERMINES = 12 * 60 * 60 * 1000;

/** Minuteur du serveur → minuteur de l'appareil. */
export function depuisServeur(d: MinuteurDistant): Minuteur {
  return {
    id: d.id, type: d.type, libelle: d.libelle, debut: Date.parse(d.debut_at), duree: d.duree_s * 1000, alerte: d.alerte_s * 1000,
    ...(d.sonnerie_s ? { sonnerie: d.sonnerie_s * 1000 } : {}), donnees: d.donnees, vuServeur: true,
  };
}

/**
 * Minuteurs partagés par le restaurant : fusionne ceux de l'appareil avec ceux du serveur.
 * - un minuteur lancé ailleurs apparaît ici ;
 * - un minuteur terminé ailleurs (déjà vu sur le serveur, qui ne l'a plus) disparaît ;
 * - un minuteur lancé ici hors ligne (jamais vu sur le serveur) reste, en attendant que son envoi passe ;
 * - un minuteur terminé ici n'est pas rajouté tant que le serveur ne le sait pas encore.
 */
export function fusionner(locaux: Minuteur[], distants: MinuteurDistant[], terminesIci: Set<string>): Minuteur[] {
  const ids = new Set(distants.map((d) => d.id));
  const gardes = locaux.filter((m) => m.type === "rangement" || ids.has(m.id) || !m.vuServeur).map((m) => (ids.has(m.id) ? { ...m, vuServeur: true } : m));
  const connus = new Set(gardes.map((m) => m.id));
  const nouveaux = distants.filter((d) => !connus.has(d.id) && !terminesIci.has(d.id)).map(depuisServeur);
  return [...gardes, ...nouveaux].sort((a, b) => a.debut - b.debut);
}

function lireTermines(): Map<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(CLE_TERMINES) || "{}") as Record<string, number>;
    return new Map(Object.entries(v).filter(([, t]) => Date.now() - t < GARDE_TERMINES));
  } catch { return new Map(); }
}
function noterTermine(id: string) {
  const m = lireTermines(); m.set(id, Date.now());
  try { localStorage.setItem(CLE_TERMINES, JSON.stringify(Object.fromEntries(m))); } catch { /* sans gravité */ }
}
function lire(): Minuteur[] {
  // Le rangement des livraisons n'est plus suivi (demande du chef exécutif) : un ancien chrono de rangement resté en mémoire est oublié.
  try { const v = JSON.parse(localStorage.getItem(CLE) || "[]"); return Array.isArray(v) ? v.filter((m: Minuteur) => m.type !== "rangement") : []; } catch { return []; }
}
function ecrire(l: Minuteur[]) { try { localStorage.setItem(CLE, JSON.stringify(l)); } catch { /* stockage indisponible : minuteurs en mémoire seulement */ } }

export function useMinuteurs() {
  const [liste, setListe] = useState<Minuteur[]>(lire);
  useEffect(() => {
    const f = (e: StorageEvent) => { if (e.key === CLE) setListe(lire()); };
    window.addEventListener("storage", f);
    return () => window.removeEventListener("storage", f);
  }, []);
  const ajouter = useCallback((m: Minuteur) => setListe((l) => { const n = [...l, m]; ecrire(n); return n; }), []);
  const retirer = useCallback((id: string) => { noterTermine(id); setListe((l) => { const n = l.filter((x) => x.id !== id); ecrire(n); return n; }); }, []);
  const synchroniser = useCallback((distants: MinuteurDistant[]) => setListe((l) => {
    const n = fusionner(l, distants, new Set(lireTermines().keys()));
    if (JSON.stringify(n) === JSON.stringify(l)) return l;
    ecrire(n); return n;
  }), []);
  return { liste, ajouter, retirer, synchroniser };
}
