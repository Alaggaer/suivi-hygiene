// Mode contrôle (DDPP, audit interne) : bilan d'une période, chapitre par chapitre du PMS.
import type { Preuves } from "./types";
import { journal, type Ligne } from "./screens/SaisiesEquipe";

export interface JourControle { jour: string; preuves: Preuves }
export type LigneJour = Ligne & { jour: string };
export interface Chapitre { titre: string; lignes: LigneJour[]; ecarts: LigneJour[]; precision?: string }
export interface Modification { jour: string; at: string; quoi: string; texte: string }
export interface Bilan {
  jours: number;
  taches: { prevues: number; faites: number; aLHeure: number; nonFaites: { jour: string; titre: string; echeance: string }[] };
  chapitres: Chapitre[];
  anomalies: (Preuves["anomalies"][number] & { jour: string })[];
  modifications: Modification[];
}

/** Ordre du classeur papier. */
const CHAPITRES: [string, string[]][] = [
  ["Températures des enceintes", ["Température"]],
  ["Réception des marchandises", ["Livraison"]],
  ["Traçabilité", ["Traçabilité"]],
  ["Huiles de friture", ["Huile"]],
  ["Refroidissement et remise en température", ["Refroidissement", "Remise en température"]],
  ["Nettoyage et désinfection", ["Nettoyage"]],
];
/** Même règle que le siège : une saisie arrivée au serveur plus de 10 min après avoir été faite (tablette hors ligne). */
const TARDIVE_MS = 10 * 60 * 1000;
const hm = (d: string) => new Date(d).toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });
const dateCourte = (d: string) => new Date(d).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" });

export function bilan(jours: JourControle[], maintenant = new Date()): Bilan {
  const lignes: LigneJour[] = jours.flatMap((j) => journal(j.preuves).map((l) => ({ ...l, jour: j.jour })));
  const chapitres = CHAPITRES.map(([titre, quoi]) => {
    const l = lignes.filter((x) => quoi.includes(x.quoi)).sort((a, b) => a.at.localeCompare(b.at));
    return { titre, lignes: l, ecarts: l.filter((x) => x.bad) } as Chapitre;
  });
  const huiles = jours.flatMap((j) => j.preuves.huiles);
  chapitres[3].precision = `${huiles.filter((h) => h.changement).length} changement(s) d'huile`;
  const refus = jours.flatMap((j) => j.preuves.livraisons).filter((l) => !l.conforme).length;
  chapitres[1].precision = `${refus} livraison(s) non conforme(s)`;

  const taches = jours.flatMap((j) => j.preuves.taches.map((t) => ({ ...t, jour: j.jour })));
  const faites = taches.filter((t) => t.faite_at);
  const modifications: Modification[] = [];
  for (const j of jours) {
    const p = j.preuves;
    const suivre = (quoi: string, x: { at: string; recu_at?: string; correction?: Preuves["releves"][number]["correction"]; rattrapage?: string | null }) => {
      if (x.correction) modifications.push({ jour: j.jour, at: x.at, quoi, texte: `corrigée par le siège (${x.correction.par}, ${dateCourte(x.correction.at)}) : « ${x.correction.motif} »` });
      if (x.rattrapage) modifications.push({ jour: j.jour, at: x.at, quoi, texte: `saisie après coup par le siège : « ${x.rattrapage} »` });
      if (x.recu_at && new Date(x.recu_at).getTime() - new Date(x.at).getTime() > TARDIVE_MS)
        modifications.push({ jour: j.jour, at: x.at, quoi, texte: `faite à ${hm(x.at)}, reçue à ${hm(x.recu_at)} (tablette hors ligne)` });
    };
    p.releves.forEach((r) => suivre(`Température · ${r.enceinte}`, r));
    p.huiles.forEach((h) => suivre(`Huile · ${h.friteuse}`, h));
    p.livraisons.forEach((l) => suivre(`Livraison · ${l.fournisseur}`, l));
    p.produits.forEach((u) => suivre(`Traçabilité · ${u.famille}`, u));
  }
  return {
    jours: jours.length,
    taches: {
      prevues: taches.length, faites: faites.length,
      aLHeure: faites.filter((t) => new Date(t.faite_at!) <= new Date(t.echeance)).length,
      nonFaites: taches.filter((t) => !t.faite_at && new Date(t.echeance) < maintenant).map((t) => ({ jour: t.jour, titre: t.titre, echeance: t.echeance })),
    },
    chapitres,
    anomalies: jours.flatMap((j) => j.preuves.anomalies.map((a) => ({ ...a, jour: j.jour }))),
    modifications: modifications.sort((a, b) => a.at.localeCompare(b.at)),
  };
}
