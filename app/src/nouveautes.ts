// « Quoi de neuf » : montré une fois à chaque personne, à sa première identification après la mise à jour.
// À compléter à chaque mise en ligne qui change quelque chose pour les équipes. Mots de cuisine, 4 lignes maximum.
// La plus récente en premier ; `version` : date de mise en ligne (suffixe b, c… si plusieurs le même jour).

export interface Nouveaute { version: string; titre: string; lignes: string[]; merci?: string }

export const NOUVEAUTES: Nouveaute[] = [
  {
    version: "2026-12-03",
    titre: "Vos retours sont pris en compte",
    lignes: [
      "Réception plus simple : une question par écran, le pavé s'ouvre tout seul pour chaque température.",
      "Les minuteurs sonnent à l'heure choisie (refroidissement, remise en température).",
      "Plusieurs photos à la suite, sans que la page se bloque.",
      "Chefs : les saisies de l'équipe sont visibles dans l'Espace PMS.",
    ],
    merci: "Merci à l'équipe de Plaisir pour ses remarques.",
  },
];

const CLE = "suivi-hygiene:nouveautes-vues";
const lire = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(CLE) || "{}") ?? {}; } catch { return {}; } };

/** Ce que cette personne n'a pas encore vu (2 mises à jour au plus ; une seule pour quelqu'un de nouveau). */
export function aVoir(profilId: string, liste = NOUVEAUTES): Nouveaute[] {
  const vue = lire()[profilId];
  if (!liste.length) return [];
  if (!vue) return liste.slice(0, 1);
  return liste.filter((n) => n.version > vue).slice(0, 2);
}

export function marquerVues(profilId: string, liste = NOUVEAUTES) {
  if (!liste.length) return;
  try { localStorage.setItem(CLE, JSON.stringify({ ...lire(), [profilId]: liste[0].version })); } catch { /* stockage indisponible : réaffiché, sans gravité */ }
}
