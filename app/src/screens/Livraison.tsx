import { CLE_BROUILLON_RECEPTION, nouvelleReception, ReceptionGuidee, type EtatReception } from "./ReceptionGuidee";
import { effacerBrouillon, lireBrouillon, type Brouillon } from "../brouillon";
import { useEffect, useId, useMemo, useState } from "react";
import type { Fournisseur, LivraisonJour } from "../types";
import type { Entree } from "../hors-ligne/stockage";
import { useContexte } from "../contexte";
import { LIBELLE_PRODUITS, trierFournisseurs } from "../logique";
import { compresserPhoto } from "../photos";
import { temp } from "../ui/outils";

const heure = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/**
 * Livraisons : la liste du jour (fournisseurs attendus en premier, livraisons déjà reçues),
 * puis la réception guidée, une question par écran (ReceptionGuidee), avec un verdict calculé (jamais choisi).
 */
export function Livraison({ onFini, enAttente = [] }: {
  onFini: () => void; enAttente?: Entree[];
}) {
  const [encours, setEncours] = useState<EtatReception | null>(null);
  // Réception commencée puis interrompue (page rechargée, appareil photo…) : on propose de la reprendre.
  const [brouillon, setBrouillon] = useState<Brouillon<EtatReception> | null>(null);
  useEffect(() => { void lireBrouillon<EtatReception>(CLE_BROUILLON_RECEPTION).then(setBrouillon); }, []);
  const abandonner = () => { void effacerBrouillon(CLE_BROUILLON_RECEPTION); setBrouillon(null); setEncours(null); };
  if (encours) return <ReceptionGuidee depart={encours} onAnnuler={abandonner} onFini={() => { setBrouillon(null); setEncours(null); }} />;
  return <ListeDuJour onRetour={onFini} onChoisir={(f) => setEncours(nouvelleReception(f))} enAttente={enAttente}
    brouillon={brouillon} onReprendre={() => brouillon && setEncours(brouillon.donnees)} onAbandonner={abandonner} />;
}

/* ---------- Liste du jour ---------- */

function ListeDuJour({ onRetour, onChoisir, enAttente, brouillon, onReprendre, onAbandonner }: {
  onRetour: () => void; onChoisir: (f: Fournisseur) => void; enAttente: Entree[];
  brouillon: Brouillon<EtatReception> | null; onReprendre: () => void; onAbandonner: () => void;
}) {
  const { api } = useContexte();
  const [fournisseurs, setFournisseurs] = useState<Fournisseur[]>([]);
  const [serveur, setServeur] = useState<LivraisonJour[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    api.fournisseurs().then(setFournisseurs).catch((e) => setErreur(e.message));
    api.livraisonsDuJour().then(setServeur).catch(() => setServeur([]));
  }, [api]);

  // Les saisies encore sur la tablette (hors ligne ou en cours d'envoi) apparaissent tout de suite.
  const recues = useMemo(() => {
    const l = serveur.map((x) => ({ ...x }));
    for (const { op } of enAttente.filter((e) => e.statut === "attente")) {
      if (op.type === "livraison" && !l.some((x) => x.id === op.id)) {
        l.push({ id: op.id, fournisseur: op.fournisseur_nom, at: op.at_client, t_camion: op.t_camion, conforme: op.conforme, action: op.action ?? null,
          produits_refuses: op.produits_refuses ?? null, pages: 1 + (op.photos_bl_suite?.length ?? 0), range_at: null });
      }
    }
    return l.sort((a, b) => a.at.localeCompare(b.at));
  }, [serveur, enAttente]);
  const tries = trierFournisseurs(fournisseurs);

  return (
    <div className="screen">
      <button className="back" onClick={onRetour}>← Retour</button>
      <h1>Livraisons du jour</h1>
      {erreur && <p className="pill bad">{erreur}</p>}
      {brouillon && (
        <div className="rg-reprise">
          <span><b>Réception {brouillon.donnees.fournisseur.nom} en cours</b> · commencée à {heure(new Date(brouillon.at).toISOString())}</span>
          <button className="opt sel" onClick={onReprendre}>Reprendre</button>
          <button className="lien" onClick={onAbandonner}>Abandonner</button>
        </div>
      )}
      <section className="card">
        <h2 className="liv-titre">Un camion arrive ? Touchez le fournisseur</h2>
        <p className="hint">Les fournisseurs attendus aujourd'hui sont en premier.</p>
        <div className="liv-fournisseurs">
          {tries.map((f) => (
            <button key={f.id} className={`liv-four ${f.attendu ? "attendu" : ""}`} onClick={() => onChoisir(f)}>
              <b>{f.nom}</b>
              <span>{[f.attendu && "attendu aujourd'hui", ...(f.produits ?? []).map((p) => LIBELLE_PRODUITS[p] ?? p), f.viande && "viande"].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
        </div>
      </section>
      <section className="card">
        <h2 className="liv-titre">Déjà reçues aujourd'hui</h2>
        {!recues.length && <p className="hint">Aucune livraison reçue pour l'instant.</p>}
        {recues.map((l) => {
          const refuseTout = l.action === "Tout refusé";
          const [statut, cls] = l.conforme ? ["Conforme", "ok"] : refuseTout ? ["Tout refusé", "bad"] : l.action === "Une partie refusée" ? ["Refus partiel", "bad"] : ["Sous réserve", "warn"];
          return (
            <div key={l.id} className="liv-ligne">
              <span className="hint num">{heure(l.at)}</span>
              <span><b>{l.fournisseur}</b> <span className="hint">· camion {temp(l.t_camion)} · BL {l.pages} page{l.pages > 1 ? "s" : ""}{l.produits_refuses ? ` · refusé : ${l.produits_refuses}` : ""}</span></span>
              <span className={`pill ${cls}`}>{statut}</span>
            </div>
          );
        })}
      </section>
    </div>
  );
}

/** Pages photographiées (bon de livraison sur plusieurs pages, ou photo d'un problème). */
export function PagesBL({ pages, onAjouter, onRetirer, demo, max = 6, libelle }: {
  pages: Blob[]; onAjouter: (b: Blob) => void; onRetirer: (i: number) => void; demo?: boolean; max?: number; libelle?: string;
}) {
  const id = useId();
  const [urls, setUrls] = useState<string[]>([]);
  const [traitement, setTraitement] = useState(false);
  useEffect(() => {
    const u = pages.map((p) => URL.createObjectURL(p));
    setUrls(u);
    return () => u.forEach((x) => URL.revokeObjectURL(x));
  }, [pages]);
  async function choisir(f: File | undefined) {
    if (!f) return;
    setTraitement(true);
    try { onAjouter(await compresserPhoto(f)); } finally { setTraitement(false); }
  }
  function simuler() {
    const c = document.createElement("canvas"); c.width = 240; c.height = 320;
    const g = c.getContext("2d")!; g.fillStyle = "#f4f6f8"; g.fillRect(0, 0, 240, 320);
    g.fillStyle = "#14202b"; g.font = "22px sans-serif"; g.fillText(`Page ${pages.length + 1}`, 70, 160);
    c.toBlob((b) => b && onAjouter(b), "image/webp", 0.7);
  }
  return (
    <div className="liv-pages">
      {libelle && <b className="liv-pages-libelle">{libelle}</b>}
      {urls.map((u, i) => (
        <div key={u} className="liv-page" style={{ backgroundImage: `url(${u})` }}>
          <span>{max > 1 ? `page ${i + 1}` : "photo"}</span>
          <button aria-label="Retirer cette photo" onClick={() => onRetirer(i)}>×</button>
        </div>
      ))}
      {pages.length < max && (
        <label htmlFor={id} className="liv-page ajout">{traitement ? "…" : pages.length ? "+ page" : max > 1 ? "Photo du BL" : "+ photo"}
          <input id={id} type="file" accept="image/*" capture="environment" onChange={(e) => { void choisir(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
      {demo && pages.length < max && <button type="button" className="sim" onClick={simuler}>Simuler</button>}
    </div>
  );
}
