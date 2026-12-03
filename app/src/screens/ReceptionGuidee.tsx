import { useEffect, useMemo, useRef, useState } from "react";
import { Beef, Carrot, Check, Fish, Milk, Package, Snowflake, Truck, type LucideIcon } from "lucide-react";
import type { FamilleFrais, Fournisseur } from "../types";
import { nouvelId, useContexte, useEnregistrer } from "../contexte";
import { PaveNumerique, temp, useToast } from "../ui/outils";
import {
  BORNES_LIVRAISON, cheminPhoto, DECISIONS_LIVRAISON, FAMILLES, familleOk, PROBLEMES_LIVRAISON, SEUILS_FAMILLES, SEUILS_LIVRAISON, verdictLivraison,
} from "../logique";
import { ecrireBrouillon, effacerBrouillon } from "../brouillon";
import { PagesBL } from "./Livraison";

/**
 * Réception d'une livraison, une question par écran (retour du pilote de Plaisir : « trop de boutons, ils ne
 * comprennent pas »). Ce qui est livré → températures (pavé ouvert tout seul, l'une après l'autre) → photo du BL →
 * état des produits → que faites-vous (seulement si non conforme) → récapitulatif. Le verdict reste calculé.
 * Le brouillon est gardé sur la tablette à chaque étape, photos comprises.
 */
export const CLE_BROUILLON_RECEPTION = "reception";

type Produit = FamilleFrais | "surgele" | "sec";
type Champ = "camion" | FamilleFrais | "surgele";
type Etape = "produits" | "temperatures" | "bl" | "controle" | "decision" | "recap";

const TUILES: { k: Produit; libelle: string; icone: LucideIcon }[] = [
  { k: "viande", libelle: "Viande", icone: Beef }, { k: "poisson", libelle: "Poisson", icone: Fish },
  { k: "bof", libelle: "Produits laitiers", icone: Milk }, { k: "legumes", libelle: "Fruits et légumes", icone: Carrot },
  { k: "surgele", libelle: "Surgelés", icone: Snowflake }, { k: "sec", libelle: "Épicerie sèche", icone: Package },
];
const estFamille = (k: string): k is FamilleFrais => k in SEUILS_FAMILLES;
const libelle = (k: Champ) => (estFamille(k) ? SEUILS_FAMILLES[k].libelle : k === "camion" ? "Camion" : "Surgelés");
const seuil = (k: Champ) => (estFamille(k) ? `entre ${temp(SEUILS_FAMILLES[k].min)} et ${temp(SEUILS_FAMILLES[k].max)}` : `${temp(SEUILS_LIVRAISON[k])} maximum`);
const champOk = (k: Champ, v: number) => (estFamille(k) ? familleOk(k, v) : v <= SEUILS_LIVRAISON[k]);

/** Ce que livre d'habitude ce fournisseur : coché d'avance, modifiable. */
function selectionInitiale(f: Fournisseur): Produit[] {
  const s: Produit[] = [...(f.familles ?? [])];
  if (f.produits?.includes("surgele")) s.push("surgele");
  if (f.produits?.includes("sec")) s.push("sec");
  return s;
}

export interface EtatReception {
  fournisseur: Fournisseur; etape: Etape; selection: Produit[]; t: Partial<Record<Champ, number>>; pages: Blob[];
  origine: boolean | null; enOrdre: boolean | null; problemes: string[]; decision: string | null; refuses: string; photoNc: Blob | null;
}
export const nouvelleReception = (f: Fournisseur): EtatReception => ({
  fournisseur: f, etape: "produits", selection: selectionInitiale(f), t: {}, pages: [], origine: null, enOrdre: null,
  problemes: [], decision: null, refuses: "", photoNc: null,
});

export function ReceptionGuidee({ depart, onAnnuler, onFini }: { depart: EtatReception; onAnnuler: () => void; onFini: () => void }) {
  const { api, site } = useContexte();
  const enregistrer = useEnregistrer();
  const toast = useToast();
  const [s, setS] = useState<EtatReception>(depart);
  const maj = (p: Partial<EtatReception>) => setS((x) => ({ ...x, ...p }));
  const [pave, setPave] = useState<Champ | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const four = s.fournisseur, demo = api.mode === "demo";

  // Brouillon gardé à chaque changement (photos comprises).
  useEffect(() => { void ecrireBrouillon(CLE_BROUILLON_RECEPTION, s); }, [s]);

  const viande = s.selection.includes("viande");
  const champs: Champ[] = useMemo(() => ["camion", ...FAMILLES.filter((f) => s.selection.includes(f)), ...(s.selection.includes("surgele") ? ["surgele" as const] : [])], [s.selection]);
  const produits = Object.fromEntries(FAMILLES.filter((f) => s.selection.includes(f) && s.t[f] !== undefined).map((f) => [f, s.t[f]!])) as Partial<Record<FamilleFrais, number>>;
  const v = verdictLivraison({ camion: s.t.camion, produits, surgele: s.selection.includes("surgele") ? s.t.surgele : undefined,
    problemes: s.enOrdre === false ? s.problemes : [], viande, origine: viande ? s.origine : null });
  const tempsKo = champs.filter((k) => s.t[k] !== undefined && !champOk(k, s.t[k]!));

  const etapes: Etape[] = ["produits", "temperatures", "bl", "controle", ...(v.conforme ? [] : ["decision" as const]), "recap"];
  const n = etapes.indexOf(s.etape) + 1;
  const okEtape: Record<Etape, boolean> = {
    produits: s.selection.length > 0,
    temperatures: champs.every((k) => s.t[k] !== undefined),
    bl: s.pages.length > 0,
    controle: (!viande || s.origine !== null) && s.enOrdre !== null && (s.enOrdre || s.problemes.length > 0),
    decision: v.conforme || (!!s.decision && (s.decision !== "Une partie refusée" || s.refuses.trim().length >= 3)),
    recap: true,
  };
  const suivante = () => maj({ etape: etapes[Math.min(etapes.length - 1, etapes.indexOf(s.etape) + 1)] });
  const precedente = () => (n === 1 ? onAnnuler() : maj({ etape: etapes[n - 2] }));

  // Températures : le pavé s'ouvre tout seul sur la première mesure manquante, puis sur la suivante.
  const dejaOuvert = useRef(false);
  useEffect(() => {
    if (s.etape !== "temperatures") { dejaOuvert.current = false; return; }
    if (!dejaOuvert.current && !pave) {
      dejaOuvert.current = true;
      const manquant = champs.find((k) => s.t[k] === undefined);
      if (manquant) setPave(manquant);
    }
  }, [s.etape, champs, s.t, pave]);

  async function valider() {
    if (s.t.camion === undefined) return;
    setEnvoi(true); setErreur(null);
    try {
      const id = nouvelId(), maintenant = Date.now();
      const photos = s.pages.map((blob) => ({ chemin: cheminPhoto(site.id, nouvelId(), maintenant), blob }));
      const nc = s.photoNc ? { chemin: cheminPhoto(site.id, nouvelId(), maintenant), blob: s.photoNc } : null;
      const dec = v.conforme ? null : s.decision;
      await enregistrer({
        type: "livraison", id, fournisseur_id: four.id, fournisseur_nom: four.nom,
        t_camion: s.t.camion, t_produits: Object.keys(produits).length ? produits : undefined,
        t_surgele: s.selection.includes("surgele") ? s.t.surgele : undefined,
        photo_bl: photos[0].chemin, photos_bl_suite: photos.slice(1).map((p) => p.chemin),
        viande, origine_ok: viande ? s.origine ?? undefined : undefined,
        conforme: v.conforme, motifs: v.conforme ? undefined : v.motifs, action: dec ?? undefined,
        produits_refuses: !v.conforme && s.refuses.trim() ? s.refuses.trim() : undefined, photo_nc: nc?.chemin,
      }, nc ? [...photos, nc] : photos);
      if (!v.conforme) await enregistrer({ type: "anomalies", lignes: [{
        id: nouvelId(), source: "livraison", ref_id: id, categorie: "Livraison", gravite: v.graveTemperature ? "majeure" : "mineure",
        titre: `Livraison ${four.nom} non conforme : ${v.motifs.join(", ")} · ${dec}${s.refuses.trim() ? ` (${s.refuses.trim()})` : ""}`, photo: nc?.chemin,
      }] });
      await effacerBrouillon(CLE_BROUILLON_RECEPTION);
      toast(dec === "Tout refusé" ? "Livraison refusée enregistrée" : "Livraison enregistrée");
      onFini();
    } catch (e) { setErreur((e as Error).message); setEnvoi(false); }
  }

  const bouton = (texte: string, ok = okEtape[s.etape]) => <button className="bigbtn" disabled={!ok} onClick={suivante}>{texte}</button>;

  return (
    <div className="screen reception rg">
      <div className="rg-tete">
        <button className="back" onClick={precedente}>{n === 1 ? "← Annuler" : "← Retour"}</button>
        <div className="rg-titre"><Truck aria-hidden size={24} /> <b>{four.nom}</b></div>
        <span className="rg-etape">Étape {n} sur {etapes.length}</span>
      </div>
      <div className="rg-progres" aria-hidden><i style={{ width: `${(n / etapes.length) * 100}%` }} /></div>

      {s.etape === "produits" && <>
        <h1>Qu'est-ce qui est livré ?</h1>
        <p className="hint">Touchez tout ce qui est dans le camion.</p>
        <div className="rg-tuiles">
          {TUILES.map(({ k, libelle: l, icone: I }) => {
            const on = s.selection.includes(k);
            return (
              <button key={k} className={`rg-tuile ${on ? "sel" : ""}`} aria-pressed={on}
                onClick={() => maj({ selection: on ? s.selection.filter((x) => x !== k) : [...s.selection, k], t: on && k !== "sec" ? { ...s.t, [k]: undefined } : s.t })}>
                <I aria-hidden size={40} strokeWidth={1.8} /><b>{l}</b>{on && <Check className="rg-coche" aria-hidden size={22} />}
              </button>
            );
          })}
        </div>
        {bouton("Continuer")}
      </>}

      {s.etape === "temperatures" && <>
        <h1>Températures</h1>
        <p className="hint">Piquez la sonde et tapez la température. Touchez une ligne pour la refaire.</p>
        <div className="rg-mesures">
          {champs.map((k) => {
            const val = s.t[k], ko = val !== undefined && !champOk(k, val);
            return (
              <button key={k} className={`rg-mesure ${val === undefined ? "" : ko ? "bad" : "ok"}`} onClick={() => setPave(k)}>
                <span><b>{libelle(k)}</b><small>{seuil(k)}</small></span>
                <strong>{val === undefined ? "Mesurer" : temp(val)}</strong>
              </button>
            );
          })}
        </div>
        {tempsKo.length > 0 && <p className="pill bad rg-alerte">Hors norme : {tempsKo.map((k) => libelle(k).toLowerCase()).join(", ")}</p>}
        {bouton("Continuer")}
      </>}

      {s.etape === "bl" && <>
        <h1>Photo du bon de livraison</h1>
        <p className="hint">Une photo par page, bien à plat et lisible.</p>
        <PagesBL pages={s.pages} onAjouter={(b) => setS((x) => ({ ...x, pages: [...x.pages, b] }))}
          onRetirer={(i) => setS((x) => ({ ...x, pages: x.pages.filter((_, j) => j !== i) }))} demo={demo} />
        {bouton("Continuer")}
      </>}

      {s.etape === "controle" && <>
        <h1>État des produits</h1>
        {tempsKo.length > 0 && <p className="pill bad rg-alerte">Température hors norme : {tempsKo.map((k) => libelle(k).toLowerCase()).join(", ")}</p>}
        {viande && (
          <div className="rg-question">
            <b>La viande a-t-elle son origine sur le BL ?</b><span className="hint">pays d'élevage et d'abattage</span>
            <div className="rg-ouinon">
              <button className={`opt big ${s.origine === true ? "sel ok" : ""}`} onClick={() => maj({ origine: true })}>Oui</button>
              <button className={`opt big ${s.origine === false ? "sel bad" : ""}`} onClick={() => maj({ origine: false })}>Non, elle manque</button>
            </div>
          </div>
        )}
        <div className="rg-question">
          <b>Les produits sont en bon état et conformes à la commande ?</b><span className="hint">emballages, dates (DLC), quantités</span>
          <div className="rg-ouinon">
            <button className={`opt big ${s.enOrdre === true ? "sel ok" : ""}`} onClick={() => maj({ enOrdre: true, problemes: [] })}>Oui, tout est bon</button>
            <button className={`opt big ${s.enOrdre === false ? "sel bad" : ""}`} onClick={() => maj({ enOrdre: false })}>Non, il y a un problème</button>
          </div>
          {s.enOrdre === false && (
            <div className="opts" style={{ marginTop: 10 }}>
              {PROBLEMES_LIVRAISON.map((p) => {
                const on = s.problemes.includes(p);
                return <button key={p} className={`opt ${on ? "sel" : ""}`} onClick={() => maj({ problemes: on ? s.problemes.filter((x) => x !== p) : [...s.problemes, p] })}>{p}</button>;
              })}
            </div>
          )}
        </div>
        {bouton("Continuer")}
      </>}

      {s.etape === "decision" && <>
        <h1>Livraison non conforme</h1>
        <p className="pill bad rg-alerte">{v.motifs.join(", ")}</p>
        <b className="rg-sous">Qu'avez-vous fait ?</b>
        <div className="liv-decisions rg-decisions">
          {DECISIONS_LIVRAISON.map((d) => (
            <button key={d.cle} className={`liv-dec ${s.decision === d.cle ? "sel" : ""}`} onClick={() => maj({ decision: d.cle })}><b>{d.cle}</b><span>{d.detail}</span></button>
          ))}
        </div>
        {s.decision && s.decision !== "Tout refusé" && (
          <label className="champ-bloc">{s.decision === "Une partie refusée" ? "Quels produits sont refusés ?" : "Réserve notée (facultatif)"}
            <input className="champ" value={s.refuses} onChange={(e) => maj({ refuses: e.target.value })} placeholder={s.decision === "Une partie refusée" ? "Ex. salade, tomates cerises" : "Ex. carton écrasé"} />
          </label>
        )}
        {s.decision && <PagesBL pages={s.photoNc ? [s.photoNc] : []} max={1} libelle="Photo du problème (facultatif)"
          onAjouter={(b) => maj({ photoNc: b })} onRetirer={() => maj({ photoNc: null })} demo={demo} />}
        {bouton("Continuer")}
      </>}

      {s.etape === "recap" && <>
        <h1>Récapitulatif</h1>
        <div className={`liv-verdict ${v.conforme ? "ok" : "bad"}`}>
          <b>{v.conforme ? "Livraison conforme" : `Non conforme · ${s.decision}`}</b>
          {!v.conforme && <> · {v.motifs.join(", ").toLowerCase()}</>}
        </div>
        <ul className="rg-recap">
          <li>{champs.map((k) => `${libelle(k)} ${temp(s.t[k]!)}`).join(" · ")}</li>
          <li>Bon de livraison : {s.pages.length} page{s.pages.length > 1 ? "s" : ""}</li>
          {viande && <li>Origine de la viande : {s.origine ? "indiquée" : "manquante"}</li>}
          {s.refuses.trim() && <li>{s.decision === "Une partie refusée" ? "Refusé" : "Réserve"} : {s.refuses.trim()}</li>}
        </ul>
        {erreur && <p className="pill bad">{erreur}</p>}
        <button className="bigbtn" disabled={envoi} onClick={valider}>
          {envoi ? "Enregistrement…" : s.decision === "Tout refusé" && !v.conforme ? "Valider le refus" : "Valider la réception"}
        </button>
      </>}

      {pave && (
        <PaveNumerique titre={`${libelle(pave)} · ${seuil(pave)}`} unite="°C" signe bornes={BORNES_LIVRAISON[estFamille(pave) ? "frais" : pave]}
          onFermer={() => setPave(null)}
          onValider={(x) => {
            const t = { ...s.t, [pave]: x };
            maj({ t });
            // Mesure suivante : le pavé se rouvre tout seul.
            const suivant = champs.find((k) => k !== pave && t[k] === undefined);
            setPave(null);
            if (suivant) setTimeout(() => setPave(suivant), 150);
          }} />
      )}
    </div>
  );
}
