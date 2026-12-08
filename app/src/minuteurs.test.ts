import { describe, expect, it } from "vitest";
import { fusionner, type Minuteur } from "./minuteurs";
import type { MinuteurDistant } from "./types";

const d = (id: string, debut = "2026-12-08T12:00:00Z"): MinuteurDistant =>
  ({ id, type: "remise_temperature", libelle: `Remise · ${id}`, debut_at: debut, duree_s: 3600, alerte_s: 3000, sonnerie_s: 900, donnees: { plat: id } });
const l = (id: string, vuServeur?: boolean): Minuteur =>
  ({ id, type: "remise_temperature", libelle: id, debut: Date.parse("2026-12-08T11:00:00Z"), duree: 1, alerte: 1, vuServeur });

describe("minuteurs partagés", () => {
  it("un minuteur lancé sur un autre appareil apparaît, avec sa sonnerie", () => {
    const r = fusionner([], [d("a")], new Set());
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: "a", sonnerie: 900_000, duree: 3_600_000, vuServeur: true });
  });
  it("terminé ailleurs : disparaît", () => expect(fusionner([l("a", true)], [], new Set())).toEqual([]));
  it("lancé ici hors ligne (jamais vu sur le serveur) : reste", () => expect(fusionner([l("a")], [], new Set()).map((m) => m.id)).toEqual(["a"]));
  it("confirmé dès qu'il est vu sur le serveur", () => expect(fusionner([l("a")], [d("a")], new Set())[0].vuServeur).toBe(true));
  it("terminé ici, serveur pas encore au courant : pas rajouté", () => expect(fusionner([], [d("a")], new Set(["a"]))).toEqual([]));
});
