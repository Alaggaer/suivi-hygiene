/**
 * Brouillon d'une saisie longue (réception de livraison), gardé sur la tablette dans IndexedDB, photos comprises.
 * Si la page se recharge au milieu (appareil photo qui fait recharger la page sur une tablette modeste, batterie,
 * fausse manœuvre), la saisie reprend là où elle en était au lieu d'être perdue (retour du pilote de Plaisir).
 */
const BASE = "suivi-hygiene-brouillons";
const MAGASIN = "brouillons";

function ouvrir(): Promise<IDBDatabase> {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(MAGASIN);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}

async function operation<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await ouvrir();
    return await new Promise<T>((ok, ko) => {
      const t = db.transaction(MAGASIN, mode);
      const r = f(t.objectStore(MAGASIN));
      t.oncomplete = () => { ok(r.result); db.close(); };
      t.onerror = () => { ko(t.error); db.close(); };
    });
  } catch { return undefined; }   // IndexedDB indisponible (navigation privée…) : on continue sans brouillon
}

export interface Brouillon<T> { donnees: T; at: number }

export const lireBrouillon = async <T>(cle: string, ageMax = 12 * 3600_000): Promise<Brouillon<T> | null> => {
  const b = await operation<Brouillon<T>>("readonly", (s) => s.get(cle) as IDBRequest<Brouillon<T>>);
  return b && Date.now() - b.at < ageMax ? b : null;
};
// Écritures l'une après l'autre : sinon une ancienne version (sans la dernière photo) pourrait arriver après la nouvelle.
let file: Promise<unknown> = Promise.resolve();
const enFile = (f: () => Promise<unknown>) => { file = file.then(f, f); return file.then(() => undefined); };
export const ecrireBrouillon = <T>(cle: string, donnees: T) =>
  enFile(() => operation("readwrite", (s) => s.put({ donnees, at: Date.now() }, cle)));
export const effacerBrouillon = (cle: string) => enFile(() => operation("readwrite", (s) => s.delete(cle)));
