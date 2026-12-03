import { describe, expect, it } from "vitest";
import { bilan, type JourControle } from "./controle";
import type { Preuves } from "./types";

const vide: Preuves = { taches: [], releves: [], huiles: [], livraisons: [], produits: [], anomalies: [] };
const r = (o: Partial<Preuves["releves"][number]>): Preuves["releves"][number] =>
  ({ id: "r", correction: null, rattrapage: null, enceinte: "CF1", valeur: 3, t_max: 4, conforme: true, action: null, par: "Karim", at: "2026-12-01T09:00:00Z", ...o });
const J: JourControle[] = [
  { jour: "2026-12-01", preuves: { ...vide,
    taches: [{ titre: "Matin", echeance: "2026-12-01T10:00:00Z", faite_at: "2026-12-01T09:00:00Z", par: "Karim" }, { titre: "Soir", echeance: "2026-12-01T20:00:00Z", faite_at: null, par: null }],
    releves: [r({}), r({ id: "r2", valeur: 7, conforme: false, action: "produits jetés" }), r({ id: "r3", recu_at: "2026-12-01T09:30:00Z" })] } },
  { jour: "2026-12-02", preuves: { ...vide,
    taches: [{ titre: "Matin", echeance: "2026-12-02T10:00:00Z", faite_at: "2026-12-02T10:20:00Z", par: "Julie" }],
    releves: [r({ id: "r4", at: "2026-12-02T09:00:00Z", correction: { motif: "erreur de frappe", valeur: 3, par: "Siège", at: "2026-12-02T15:00:00Z" } })] } },
];

describe("bilan du mode contrôle", () => {
  const b = bilan(J, new Date("2026-12-03T12:00:00Z"));
  it("tâches : prévues, faites, à l'heure, oubliées", () => {
    expect(b.taches).toMatchObject({ prevues: 3, faites: 2, aLHeure: 1 });
    expect(b.taches.nonFaites).toEqual([{ jour: "2026-12-01", titre: "Soir", echeance: "2026-12-01T20:00:00Z" }]);
  });
  it("écarts du chapitre températures", () => {
    const t = b.chapitres[0];
    expect(t.lignes).toHaveLength(4);
    expect(t.ecarts.map((x) => x.jour)).toEqual(["2026-12-01"]);
  });
  it("corrigée : c'est la valeur corrigée qui compte, et la correction est listée", () => {
    expect(b.modifications.some((m) => m.texte.includes("erreur de frappe"))).toBe(true);
  });
  it("saisie arrivée en retard (hors ligne) listée", () => {
    expect(b.modifications.some((m) => m.texte.includes("tablette hors ligne"))).toBe(true);
  });
});
