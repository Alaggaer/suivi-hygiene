import type { AlerteProduit, Anomalie, Tache } from "../types";
import { LIBELLE_ALERTE } from "./AlertesProduit";
import { duree, hm, useMaintenant } from "../ui/outils";
import { etatTache, niveauEscalade, tachesALheure, trierTaches } from "../logique";
import {
  BellRing, ClipboardList, Droplet, FolderLock, PackageX, ScanLine, Sparkles, SprayCan, Thermometer, Timer, TriangleAlert, Truck,
  CalendarClock, ListChecks, type LucideIcon,
} from "lucide-react";

/** Icône de chaque type de tâche (accueil). */
const ICONE_TACHE: Record<string, LucideIcon> = {
  releves: Thermometer, huile: Droplet, nettoyage: Sparkles, dlc: CalendarClock, stock_carte: PackageX, autre: ListChecks,
};
const Ico = ({ i: I, taille = 22 }: { i: LucideIcon; taille?: number }) => <I aria-hidden="true" size={taille} strokeWidth={2} />;

const SOUS: Record<string, string> = {
  releves: "Toutes les enceintes", huile: "Chaque friteuse · languette ou testeur", dlc: "Chambres froides et réserve",
  nettoyage: "Cochez chaque élément", stock_carte: "Produits sortis de la carte", autre: "",
};

export function Accueil({ taches, anomalies, stocksAFaire = 0, alertes = [], onTache, onAller }: {
  taches: Tache[]; anomalies: Anomalie[]; stocksAFaire?: number; alertes?: AlerteProduit[];
  onTache: (t: Tache) => void; onAller: (ecran: "releves" | "huile" | "anomalies" | "stocks" | "alertes" | "produits_entretien" | "pms" | "livraison" | "produit" | "minuteur" | "signaler") => void;
}) {
  const maintenant = useMaintenant(1000);
  // Le nettoyage a son propre bloc, pour ne pas noyer les autres tâches.
  const nettoyage = trierTaches(taches.filter((t) => t.type === "nettoyage"), maintenant)
    .sort((a, b) => Date.parse(a.echeance) - Date.parse(b.echeance));
  const principales = taches.filter((t) => t.type !== "nettoyage");
  const liste = trierTaches(principales, maintenant);
  // Retour de Plaisir : moins de défilement. Les tâches faites tiennent sur une ligne, en bas de la liste.
  const aFaire = liste.filter((t) => !t.faite_at);
  const faitesTriees = liste.filter((t) => t.faite_at).sort((a, b) => Date.parse(a.faite_at!) - Date.parse(b.faite_at!));
  const faites = principales.filter((t) => t.faite_at);
  const aLheure = tachesALheure(principales);
  const nettoyageFait = nettoyage.filter((t) => t.faite_at).length;

  return (
    <div className="home">
      {alertes.filter((a) => !a.reponses.length).map((a) => (
        <button key={a.id} className={`al-bandeau ${a.type}`} onClick={() => onAller("alertes")}>
          <b>{LIBELLE_ALERTE[a.type]} : {a.produit}</b>
          <span>{a.type === "retrait" ? "Vérifiez si vous en avez" : "Vérifiez et réétiquetez"} · avant {hm(a.echeance)}</span>
        </button>
      ))}
      {/* Retour de Plaisir : les actions en premier, en gros boutons ; le reste dessous, sans défiler. */}
      <section className="actions actions-haut">
        <button className="act main" onClick={() => onAller("livraison")}><span className="act-ico"><Ico i={Truck} taille={30} /></span><b>Livraison</b><span>Températures, BL</span></button>
        <button className="act main" onClick={() => onAller("huile")}><span className="act-ico"><Ico i={Droplet} taille={30} /></span><b>Huile</b><span>Test, filtrage, changement</span></button>
        <button className="act main" onClick={() => onAller("produit")}><span className="act-ico"><Ico i={ScanLine} taille={30} /></span><b>Traçabilité</b><span>Photo de l'étiquette</span></button>
        <button className="act alert" onClick={() => onAller("signaler")}><span className="act-ico"><Ico i={TriangleAlert} taille={28} /></span><b>Signaler</b><span>Un problème, une photo</span></button>
      </section>
      <div className="home-bas">
      <div className="col-taches">
      <section className="panel">
        <h2><Ico i={ClipboardList} /> À faire aujourd'hui <small>{principales.length - faites.length} restantes</small></h2>
        <div className="tasks">
          {liste.length > 0 && aFaire.length === 0 && <p className="hint t-ok">Tout est fait pour le moment.</p>}
          {liste.length === 0 && <p className="hint">Aucune tâche prévue aujourd'hui. Le siège paramètre les tâches de chaque restaurant.</p>}
          {aFaire.map((t) => {
            const e = etatTache(t, maintenant), d = Date.parse(t.echeance) - maintenant;
            const retard = -d;
            return (
              <button key={t.id} className={`task ${e}`} disabled={e === "faite"} onClick={() => onTache(t)}>
                <span className="stripe" />
                <span className="task-ico"><Ico i={ICONE_TACHE[t.type] ?? ListChecks} taille={26} /></span>
                <span>
                  <span className="t">{t.titre}</span><br /><span className="s">{SOUS[t.type]}</span>
                  {e === "retard" && <><br /><span className="esc">{{ responsable: "Responsable de site prévenu", chef: "Chef prévenu", aucune: "À faire maintenant" }[niveauEscalade(retard)]}</span></>}
                </span>
                <span className="when">
                  {e === "faite" && <><b>Faite</b>{hm(t.faite_at!)}{Date.parse(t.faite_at!) > Date.parse(t.echeance) && ` · +${duree(Date.parse(t.faite_at!) - Date.parse(t.echeance))}`} · {t.faite_par_nom}</>}
                  {e === "retard" && <><b className="num">+{duree(d)}</b>en retard · prévu {hm(t.echeance)}</>}
                  {e === "bientot" && <><b className="num">{duree(d)}</b>restantes · avant {hm(t.echeance)}</>}
                  {e === "avenir" && <><b className="num">{hm(t.echeance)}</b>dans {duree(d)}</>}
                </span>
              </button>
            );
          })}
        </div>
        {faitesTriees.length > 0 && (
          <div className="faites" aria-label="Tâches faites">
            {faitesTriees.map((t) => (
              <button key={t.id} className="task faite mini" onClick={() => onTache(t)}>
                <Ico i={ICONE_TACHE[t.type] ?? ListChecks} taille={18} />
                <span className="t">{t.titre}</span>
                <span className="s">{hm(t.faite_at!)}{Date.parse(t.faite_at!) > Date.parse(t.echeance) && ` (+${duree(Date.parse(t.faite_at!) - Date.parse(t.echeance))})`} · {t.faite_par_nom}</span>
              </button>
            ))}
          </div>
        )}
        <p className="kpi">Aujourd'hui : <b>{aLheure} tâche{aLheure > 1 ? "s" : ""} faite{aLheure > 1 ? "s" : ""} à l'heure</b> sur {principales.length} · indicateur suivi par le siège</p>
      </section>
      </div>
      <div className="col-cote">
      {nettoyage.length > 0 && (
        <section className="panel nt-panel" aria-label="Nettoyage du jour">
          <h2><Ico i={Sparkles} /> Nettoyage du jour <small>{nettoyageFait}/{nettoyage.length} zone{nettoyage.length > 1 ? "s" : ""} faite{nettoyage.length > 1 ? "s" : ""}</small></h2>
          <div className="nt-zones">
            {nettoyage.map((t) => {
              const e = etatTache(t, maintenant);
              return (
                <button key={t.id} className={`nt-zone ${e}`} disabled={e === "faite"} onClick={() => onTache(t)}>
                  <b>{t.titre.replace(/^Nettoyage /, "").replace(/^./, (c) => c.toUpperCase())}</b>
                  <span>{e === "faite" ? `fait ${hm(t.faite_at!)}` : e === "retard" ? `en retard · ${hm(t.echeance)}` : `avant ${hm(t.echeance)}`}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      <section className="autres" aria-label="Autres">
          {alertes.length > 0 && (
            <button className="act petit" onClick={() => onAller("alertes")}>
              <Ico i={BellRing} /><b>Alertes produit</b>
              {alertes.some((a) => !a.reponses.length) && <span className="badge">{alertes.filter((a) => !a.reponses.length).length}</span>}
            </button>
          )}
          <button className="act petit" onClick={() => onAller("minuteur")}><Ico i={Timer} /><b>Minuteur</b></button>
          <button className="act petit" onClick={() => onAller("stocks")}>
            <Ico i={PackageX} /><b>Stocks morts</b>{stocksAFaire > 0 && <span className="badge">{stocksAFaire}</span>}
          </button>
          <button className="act petit" onClick={() => onAller("anomalies")}>
            <Ico i={TriangleAlert} /><b>Anomalies du site</b>{anomalies.length > 0 && <span className="badge">{anomalies.length}</span>}
          </button>
          <button className="act petit" onClick={() => onAller("pms")}><Ico i={FolderLock} /><b>Espace PMS</b></button>
          <button className="act petit" onClick={() => onAller("produits_entretien")}><Ico i={SprayCan} /><b>Produits d'entretien</b></button>
          <button className="act petit discret" onClick={() => onAller("releves")}><Ico i={Thermometer} /><b>Température hors planning</b></button>
      </section>
      </div>
      </div>
    </div>
  );
}
