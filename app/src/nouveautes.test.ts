import { beforeEach, describe, expect, it } from "vitest";
import { aVoir, marquerVues, type Nouveaute } from "./nouveautes";

const L: Nouveaute[] = [
  { version: "2026-12-10", titre: "c", lignes: [] },
  { version: "2026-12-05", titre: "b", lignes: [] },
  { version: "2026-12-03", titre: "a", lignes: [] },
];
const memoire = new Map<string, string>();
beforeEach(() => {
  memoire.clear();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => memoire.get(k) ?? null, setItem: (k: string, v: string) => void memoire.set(k, v),
  } as Storage;
});

describe("Quoi de neuf", () => {
  it("personne nouvelle : seulement la dernière", () => expect(aVoir("p1", L).map((n) => n.titre)).toEqual(["c"]));
  it("une fois vue, plus rien", () => { marquerVues("p1", L); expect(aVoir("p1", L)).toEqual([]); });
  it("chaque personne a son propre suivi", () => { marquerVues("p1", L); expect(aVoir("p2", L)).toHaveLength(1); });
  it("en retard de plusieurs versions : les 2 plus récentes", () => {
    memoire.set("suivi-hygiene:nouveautes-vues", JSON.stringify({ p1: "2026-12-01" }));
    expect(aVoir("p1", L).map((n) => n.titre)).toEqual(["c", "b"]);
  });
});
