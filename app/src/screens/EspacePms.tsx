import { deconnecterAppareil } from "../deconnexion";
import { useEffect, useState } from "react";
import type { ClasseurSite, DocumentArchive, DocumentPms, TypeDocument, ActionPlan, AppareilMesure, ControleSite, EtatVisites, MethodeMesure, Profil, RubriqueControle, Visite } from "../types";
import { EtatEurofins, FormAnalyses, FormVisite, ListeVisites } from "./Visites";
import { Attendus, FormDocument, ListeArchives, ListeClasseur } from "./Classeur";
import { useFiche } from "./Nettoyage";
import { nouvelId, useContexte, useEnregistrer, useFile } from "../contexte";
import { actionEnRetard, cheminPhoto, clotureSiege, ETAT_CONTROLE, lectureConforme, transitionPermise, BORNES_MESURE, BORNES_REFERENCE_HUILE, lecturePlausible } from "../logique";
import { ChampPhoto } from "../ui/Photo";
import { useToast } from "../ui/outils";
import { useDocument } from "./AlertesProduit";
import { SaisiesEquipe } from "./SaisiesEquipe";
import { Controle } from "./Controle";

type Section = "controle" | "equipe" | "actions" | RubriqueControle | "sondes" | "visites" | "documents";
const auj = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const date = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const PERIODE: Record<number, string> = { 1: "chaque mois", 2: "tous les 2 mois", 3: "tous les 3 mois", 6: "tous les 6 mois", 12: "chaque année", 24: "tous les 2 ans" };
const Etat = ({ e }: { e: string }) => <span className={`pill ${ETAT_CONTROLE[e]?.classe ?? "none"}`}>{ETAT_CONTROLE[e]?.libelle ?? e}</span>;

/**
 * Espace PMS de la tablette, réservé au chef et au responsable de site :
 * saisies de l'équipe, plan d'action, entretien technique, nuisibles (3D), sondes et thermomètres.
 */
export function EspacePms({ onFini }: { onFini: () => void }) {
  const { api, site, profil } = useContexte();
  const [section, setSection] = useState<Section | null>(null);
  const [actions, setActions] = useState<ActionPlan[] | null>(null);
  const [controles, setControles] = useState<ControleSite[] | null>(null);
  const [sondes, setSondes] = useState<AppareilMesure[] | null>(null);
  const [visites, setVisites] = useState<EtatVisites | null>(null);
  const [classeur, setClasseur] = useState<ClasseurSite | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const charger = () => Promise.all([api.planAction(site.id).then(setActions), api.etatControles(site.id).then(setControles), api.etatMetrologie(site.id).then(setSondes),
    api.etatVisites(site.id).then(setVisites), api.documentsSite(site.id).then(setClasseur)])
    .catch(() => setErreur("Espace PMS indisponible sans réseau. Reconnectez la tablette puis réessayez."));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (profil.role !== "equipe") charger(); }, [api, site.id]);

  if (profil.role === "equipe") return (
    <div className="screen"><button className="back" onClick={onFini}>← Retour</button><h1>Espace PMS</h1>
      <p className="pill warn">Réservé au chef et au responsable de site. Connectez-vous avec votre code.</p></div>
  );
  // Au retour, relire ; et relire encore un peu après, le temps que les saisies faites à l'instant arrivent au serveur.
  const retour = () => { setSection(null); charger(); window.setTimeout(charger, 2500); };
  if (section === "controle" && actions && controles && sondes && visites && classeur)
    return <Controle pms={{ actions, controles, sondes, visites, classeur }} onRetour={retour} />;
  if (section === "equipe") return <SaisiesEquipe onRetour={retour} />;
  if (section === "actions" && actions) return <PlanAction actions={actions} setActions={setActions} onRetour={retour} />;
  if ((section === "entretien" || section === "nuisibles") && controles) return <Controles rubrique={section} controles={controles} setControles={setControles} onRetour={retour} />;
  if (section === "documents" && classeur) return <DocumentsTablette classeur={classeur} recharger={() => api.documentsSite(site.id).then(setClasseur)} onRetour={retour} />;
  if (section === "visites" && visites) return <VisitesTablette etat={visites} setEtat={setVisites} onRetour={retour} />;
  if (section === "sondes" && sondes) return <Sondes sondes={sondes} setSondes={setSondes} onRetour={retour} recharger={charger} />;

  const a = auj();
  const ouvertes = actions?.filter((x) => x.statut !== "verifiee") ?? [];
  const aFaire = (r: RubriqueControle) => controles?.filter((c) => c.rubrique === r && (c.etat === "retard" || c.etat === "jamais")).length ?? 0;
  const tuiles: { s: Section; titre: string; sous: string; alerte: number }[] = [
    { s: "controle", titre: "Contrôle (DDPP, audit)", sous: "Les preuves du PMS sur une période, et le PDF", alerte: 0 },
    { s: "equipe", titre: "Saisies de l'équipe", sous: "Qui a saisi quoi, jour par jour (7 jours)", alerte: 0 },
    { s: "actions", titre: "Plan d'action", sous: actions ? `${ouvertes.length} en cours · ${ouvertes.filter((x) => actionEnRetard(x, a)).length} en retard` : "…",
      alerte: ouvertes.filter((x) => actionEnRetard(x, a) || (x.statut === "ouverte" && !x.echeance)).length },
    { s: "entretien", titre: "Entretien technique", sous: "Condenseurs, hotte, joints, sols, siphons", alerte: aFaire("entretien") },
    { s: "nuisibles", titre: "Nuisibles (3D)", sous: "Prestataire, appâts, moustiquaires, bas de portes", alerte: aFaire("nuisibles") },
    { s: "sondes", titre: "Thermomètres et testeur d'huile", sous: "Vérification annuelle", alerte: sondes ? (sondes.length ? sondes.filter((x) => x.etat !== "a_jour" && x.etat !== "bientot").length : 1) : 0 },
    { s: "documents", titre: "Documents du PMS", sous: "Plan HACCP, procédures, attestations, contrats",
      alerte: classeur ? classeur.attendus.filter((a) => !a.present).length + classeur.documents.filter((d) => d.etat === "retard").length : 0 },
    { s: "visites", titre: "Visites et analyses", sous: "Eurofins, services officiels, analyses bactériologiques",
      alerte: visites && (visites.etat_eurofins === "retard" || visites.etat_eurofins === "jamais") ? 1 : 0 },
  ];
  return (
    <div className="screen">
      <button className="back" onClick={onFini}>← Retour</button>
      <h1>Espace PMS</h1>
      <p className="hint">Plan de maîtrise sanitaire de {site.nom}. Tout écart devient une action à suivre jusqu'à sa correction.</p>
      {erreur && <p className="pill bad">{erreur}</p>}
      <section className="actions">
        {tuiles.map((t) => (
          <button key={t.s} className="act main" onClick={() => setSection(t.s)} disabled={!actions || !controles || !sondes || !visites || !classeur}>
            <b>{t.titre}</b><span>{t.sous}</span>{t.alerte > 0 && <span className="badge">{t.alerte}</span>}
          </button>
        ))}
      </section>
      <Deconnexion />
    </div>
  );
}

/** Déconnecter cet appareil (téléphone d'un chef, tablette à changer…). Réservé au chef et au responsable : il faudra
 *  l'identifiant et le mot de passe du restaurant pour le reconnecter. Refusé tant que des saisies attendent d'être envoyées. */
function Deconnexion() {
  const { api, file } = useContexte();
  const { etat } = useFile(file);
  const [ouvert, setOuvert] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const enAttente = etat.attente + etat.bloquees;
  return (
    <section className="card deco">
      {!ouvert ? (
        <button className="lien" onClick={() => setOuvert(true)}>Déconnecter cet appareil</button>
      ) : (
        <>
          <b>Déconnecter cet appareil ?</b>
          <p className="hint">Pour le reconnecter, il faudra l'identifiant et le mot de passe du restaurant (le siège les a). Les autres appareils du restaurant restent connectés.</p>
          {enAttente > 0 && <p className="pill bad">{enAttente} saisie(s) pas encore envoyée(s) : elles seraient perdues. Attendez « Tout est envoyé » (réseau rétabli) avant de déconnecter.</p>}
          <div className="opts">
            <button className="opt" onClick={() => setOuvert(false)}>Annuler</button>
            <button className="opt danger" disabled={enAttente > 0 || enCours} onClick={() => { setEnCours(true); void deconnecterAppareil(api); }}>{enCours ? "Déconnexion…" : "Déconnecter"}</button>
          </div>
        </>
      )}
    </section>
  );
}

/* ---------- Plan d'action ---------- */
function PlanAction({ actions, setActions, onRetour }: { actions: ActionPlan[]; setActions: (l: ActionPlan[]) => void; onRetour: () => void }) {
  const { api, site, profil } = useContexte();
  const enregistrer = useEnregistrer();
  const toast = useToast();
  const doc = useDocument(api);
  const [profils, setProfils] = useState<Profil[]>([]);
  const [prevoir, setPrevoir] = useState<ActionPlan | null>(null);
  const [corriger, setCorriger] = useState<ActionPlan | null>(null);
  const [voirCloses, setVoirCloses] = useState(false);
  useEffect(() => { api.profils().then(setProfils).catch(() => {}); }, [api]);
  const maj = (id: string, p: Partial<ActionPlan>) => setActions(actions.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const a = auj();
  const liste = actions.filter((x) => voirCloses || x.statut !== "verifiee");

  return (
    <div className="screen">
      <button className="back" onClick={onRetour}>← Espace PMS</button>
      <h1>Plan d'action</h1>
      <p className="hint">Pour chaque écart : l'action prévue, qui s'en charge, pour quand, puis la preuve de correction. Close par le chef ou le responsable ; une action critique ou un écart PMS majeur (contrôle, sonde, visite, analyse) est validé par le siège.</p>
      <doc.Visionneuse />
      {!liste.length && <p className="pill ok">Aucune action en cours.</p>}
      {liste.map((x) => {
        const retard = actionEnRetard(x, a);
        return (
          <section key={x.id} className={`card pa-carte g-${x.gravite} ${x.statut}`}>
            <div className="pa-tete">
              <b>{x.titre}</b>
              <span className={`pill ${x.statut === "verifiee" ? "ok" : x.statut === "traitee" ? "warn" : "bad"}`}>{{ ouverte: "À corriger", traitee: "Corrigée", verifiee: "Close" }[x.statut]}</span>
            </div>
            <p className="hint">{x.categorie} · {x.gravite} · signalée le {date(x.cree_at)}{x.photo && <> · <button className="lien" onClick={() => doc.ouvrir(x.photo!, "image/webp")}>photo</button></>}</p>
            {x.action_prevue
              ? <p className={`pa-plan ${retard ? "retard" : ""}`}>→ {x.action_prevue}{x.responsable && <> · <b>{x.responsable}</b></>}{x.echeance && <> · avant le <b>{date(x.echeance)}</b></>}{retard && " · en retard"}</p>
              : x.statut === "ouverte" && <p className="pa-plan retard">Action pas encore prévue</p>}
            {x.traitee_commentaire && <p className="hint">Correction : {x.traitee_commentaire}{x.traitee_par && ` (${x.traitee_par})`}</p>}
            <div className="opts">
              {x.statut === "ouverte" && <button className="opt" onClick={() => setPrevoir(x)}>{x.action_prevue ? "Modifier l'action" : "Prévoir l'action"}</button>}
              {x.statut === "ouverte" && <button className="opt sel" onClick={() => setCorriger(x)}>Corrigé</button>}
              {x.statut === "traitee" && transitionPermise("traitee", "verifiee", profil.role, x.gravite, x.source) && (
                <button className="opt sel" onClick={async () => { await enregistrer({ type: "anomalie_statut", anomalie_id: x.id, statut: "verifiee" }); maj(x.id, { statut: "verifiee" }); toast("Action close"); }}>Clore</button>
              )}
              {x.statut === "traitee" && !transitionPermise("traitee", "verifiee", profil.role, x.gravite, x.source) && <span className="hint">À valider par {clotureSiege(x.gravite, x.source) ? "le siège" : "le chef"}</span>}
              {x.preuve && <button className="lien" onClick={() => doc.ouvrir(x.preuve!, "image/webp")}>preuve</button>}
            </div>
          </section>
        );
      })}
      <button className="lien" onClick={() => setVoirCloses(!voirCloses)}>{voirCloses ? "Masquer les actions closes" : "Voir aussi les actions closes (30 jours)"}</button>

      {prevoir && <FormPrevoir action={prevoir} profils={profils} onAnnuler={() => setPrevoir(null)} onValider={async (act, ech, resp) => {
        await enregistrer({ type: "action_planifiee", anomalie_id: prevoir.id, action: act, echeance: ech, responsable_id: resp });
        maj(prevoir.id, { action_prevue: act, echeance: ech, responsable_id: resp, responsable: profils.find((p) => p.id === resp)?.nom ?? null });
        setPrevoir(null); toast("Action prévue");
      }} />}
      {corriger && <FormCorriger action={corriger} onAnnuler={() => setCorriger(null)} onValider={async (com, photo) => {
        const chemin = photo ? cheminPhoto(site.id, nouvelId(), Date.now()) : undefined;
        await enregistrer({ type: "anomalie_statut", anomalie_id: corriger.id, statut: "traitee", commentaire: com || undefined, preuve: chemin },
          photo && chemin ? [{ chemin, blob: photo }] : []);
        maj(corriger.id, { statut: "traitee", traitee_commentaire: com || null, traitee_par: profil.nom, preuve: chemin ?? null });
        setCorriger(null); toast("Correction enregistrée");
      }} />}
    </div>
  );
}

function FormPrevoir({ action, profils, onAnnuler, onValider }: {
  action: ActionPlan; profils: Profil[]; onAnnuler: () => void; onValider: (action: string, echeance: string, resp: string | null) => Promise<void>;
}) {
  const [act, setAct] = useState(action.action_prevue ?? "");
  const [ech, setEch] = useState(action.echeance ?? "");
  const [resp, setResp] = useState(action.responsable_id ?? "");
  const [envoi, setEnvoi] = useState(false);
  const manque = act.trim().length < 3 ? "Décrivez l'action" : !ech ? "Choisissez une échéance" : ech < auj() ? "Échéance déjà passée" : null;
  return (
    <div id="sheet" className="open" role="dialog" aria-modal="true">
      <div className="pad" style={{ width: "min(600px,100%)" }}>
        <h3>Action prévue</h3>
        <p className="hint">{action.titre}</p>
        <label className="champ-bloc">Que faut-il faire ?<input className="champ" value={act} onChange={(e) => setAct(e.target.value)} placeholder="Ex. faire changer le joint par le frigoriste" /></label>
        <label className="champ-bloc">Pour quand ?<input className="champ" type="date" min={auj()} value={ech} onChange={(e) => setEch(e.target.value)} /></label>
        <label className="champ-bloc">Qui s'en charge ?
          <select className="champ" value={resp} onChange={(e) => setResp(e.target.value)}>
            <option value="">—</option>{profils.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
          </select></label>
        <div className="btnrow">
          <button className="bigbtn ghost" onClick={onAnnuler}>Annuler</button>
          <button className="bigbtn ok" disabled={!!manque || envoi} onClick={async () => { setEnvoi(true); await onValider(act.trim(), ech, resp || null); }}>{manque ?? "Enregistrer"}</button>
        </div>
      </div>
    </div>
  );
}

function FormCorriger({ action, onAnnuler, onValider }: { action: ActionPlan; onAnnuler: () => void; onValider: (com: string, photo: Blob | null) => Promise<void> }) {
  const { api } = useContexte();
  const [com, setCom] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [envoi, setEnvoi] = useState(false);
  return (
    <div id="sheet" className="open" role="dialog" aria-modal="true">
      <div className="pad" style={{ width: "min(600px,100%)" }}>
        <h3>Qu'avez-vous fait ?</h3>
        <p className="hint">{action.titre}</p>
        <textarea value={com} onChange={(e) => setCom(e.target.value)} maxLength={500} placeholder="Ex. joint changé par Froid Service le 12/11" aria-label="Correction" />
        <ChampPhoto texte="Photo de la correction (preuve)" photo={photo} onPhoto={setPhoto} demo={api.mode === "demo"} />
        <div className="btnrow">
          <button className="bigbtn ghost" onClick={onAnnuler}>Annuler</button>
          <button className="bigbtn ok" disabled={com.trim().length < 3 || envoi} onClick={async () => { setEnvoi(true); await onValider(com.trim(), photo); }}>
            {com.trim().length < 3 ? "Décrivez la correction" : photo ? "Corrigé" : "Corrigé (sans photo)"}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Contrôles périodiques ---------- */
function Controles({ rubrique, controles, setControles, onRetour }: {
  rubrique: RubriqueControle; controles: ControleSite[]; setControles: (l: ControleSite[]) => void; onRetour: () => void;
}) {
  const { api, site, profil } = useContexte();
  const enregistrer = useEnregistrer();
  const toast = useToast();
  const doc = useDocument(api);
  const [ouvert, setOuvert] = useState<ControleSite | null>(null);
  const liste = controles.filter((c) => c.rubrique === rubrique);
  const ordre = { retard: 0, jamais: 1, bientot: 2, a_jour: 3, hors_service: 0 };
  if (ouvert) return <FormControle c={ouvert} onAnnuler={() => setOuvert(null)} onValider={async (d) => {
    const chemin = d.photo ? cheminPhoto(site.id, nouvelId(), Date.now()) : undefined;
    await enregistrer({ type: "controle_fait", id: nouvelId(), modele_id: ouvert.id, date_realisation: d.date, conforme: d.conforme,
      observation: d.observation || undefined, prestataire: d.prestataire || undefined, photo: chemin }, d.photo && chemin ? [{ chemin, blob: d.photo }] : []);
    const prochaine = new Date(`${d.date}T12:00:00`); prochaine.setMonth(prochaine.getMonth() + ouvert.periodicite_mois);
    setControles(controles.map((x) => (x.id === ouvert.id ? { ...x, etat: "a_jour", prochaine: prochaine.toLocaleDateString("sv-SE"),
      dernier: { date: d.date, conforme: d.conforme, observation: d.observation || null, prestataire: d.prestataire || null, photo: chemin ?? null, document: null, par: profil.nom } } : x)));
    setOuvert(null); toast(d.conforme ? "Contrôle enregistré" : "Contrôle enregistré : une action est ajoutée au plan d'action");
  }} />;
  return (
    <div className="screen">
      <button className="back" onClick={onRetour}>← Espace PMS</button>
      <h1>{rubrique === "entretien" ? "Entretien technique" : "Nuisibles (3D)"}</h1>
      <doc.Visionneuse />
      {[...liste].sort((a, b) => ordre[a.etat] - ordre[b.etat]).map((c) => (
        <section key={c.id} className="card pa-carte">
          <div className="pa-tete"><b>{c.titre}</b><Etat e={c.etat} /></div>
          <p className="hint">{PERIODE[c.periodicite_mois]}{c.prestataire && " · par un prestataire"}
            {c.dernier ? <> · dernier le {date(c.dernier.date)} ({c.dernier.conforme ? "conforme" : "non conforme"}{c.dernier.par && `, ${c.dernier.par}`})</> : " · jamais enregistré"}
            {c.prochaine && <> · prochain avant le <b>{date(c.prochaine)}</b></>}</p>
          {c.methode && <p className="pn-methode">{c.methode}</p>}
          <div className="opts">
            <button className="opt sel" onClick={() => setOuvert(c)}>Enregistrer un contrôle</button>
            {c.dernier?.photo && <button className="lien" onClick={() => doc.ouvrir(c.dernier!.photo!, "image/webp")}>dernière photo</button>}
            {c.dernier?.document && <button className="lien" onClick={() => doc.ouvrir(c.dernier!.document!, "application/pdf")}>rapport</button>}
          </div>
        </section>
      ))}
    </div>
  );
}

function FormControle({ c, onAnnuler, onValider }: {
  c: ControleSite; onAnnuler: () => void;
  onValider: (d: { date: string; conforme: boolean; observation: string; prestataire: string; photo: Blob | null }) => Promise<void>;
}) {
  const { api } = useContexte();
  const [d, setD] = useState(auj());
  const [conforme, setConforme] = useState<boolean | null>(null);
  const [obs, setObs] = useState("");
  const [presta, setPresta] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const photoExigee = c.preuve !== "aucune" || conforme === false;
  const manque = conforme === null ? "Conforme ou non ?" : !conforme && obs.trim().length < 3 ? "Décrivez le problème"
    : photoExigee && !photo ? (c.preuve === "document" ? "Photographiez le rapport ou le certificat" : "Prenez la photo") : null;
  return (
    <div className="screen">
      <button className="back" onClick={onAnnuler}>← Annuler</button>
      <h1>{c.titre}</h1>
      {c.methode && <p className="sm-consigne">{c.methode}</p>}
      <section className="card sm-form">
        <label className="champ-bloc">Date du contrôle<input className="champ" type="date" max={auj()} value={d} onChange={(e) => e.target.value && setD(e.target.value)} /></label>
        {c.prestataire && <label className="champ-bloc">Entreprise<input className="champ" value={presta} onChange={(e) => setPresta(e.target.value)} placeholder="Nom du prestataire" /></label>}
        <div className="opts">
          <button className={`opt ${conforme === true ? "sel" : ""}`} onClick={() => setConforme(true)}>Conforme</button>
          <button className={`opt ${conforme === false ? "sel bad" : ""}`} onClick={() => setConforme(false)}>Pas conforme</button>
        </div>
        {conforme === false && <label className="champ-bloc">Quel est le problème ?<input className="champ" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex. joint de la CF positive déchiré" /></label>}
        {conforme === true && <label className="champ-bloc">Remarque (facultatif)<input className="champ" value={obs} onChange={(e) => setObs(e.target.value)} /></label>}
        {(photoExigee || conforme !== null) && <ChampPhoto texte={c.preuve === "document" ? "Photo du rapport ou du certificat" : conforme === false ? "Photo du problème" : "Photo"}
          photo={photo} onPhoto={setPhoto} demo={api.mode === "demo"} />}
        {conforme === false && <p className="hint">Une action sera ajoutée au plan d'action.</p>}
        <button className="bigbtn" disabled={!!manque || envoi} onClick={async () => { setEnvoi(true); await onValider({ date: d, conforme: !!conforme, observation: obs.trim(), prestataire: presta.trim(), photo }); }}>
          {manque ?? "Enregistrer"}</button>
      </section>
    </div>
  );
}

/* ---------- Sondes et thermomètres ---------- */
const LIB_TYPE: Record<AppareilMesure["type"], string> = { sonde: "Sonde", infrarouge: "Thermomètre infrarouge", enregistreur: "Enregistreur", testeur_huile: "Testeur d'huile", autre: "Appareil" };
const METHODES: { cle: MethodeMesure; libelle: string; consigne: string; huile?: boolean }[] = [
  { cle: "glace", libelle: "Glace fondante", consigne: "Remplissez un verre de glace pilée, complétez d'eau froide, remuez et attendez 3 minutes. Plongez la sonde au centre sans toucher le fond : elle doit afficher entre −1 et +1 °C." },
  { cle: "ebullition", libelle: "Eau bouillante", consigne: "Plongez la sonde dans l'eau à gros bouillons sans toucher le fond : elle doit afficher 100 °C (± 1)." },
  { cle: "huile_reference", libelle: "Huile de référence", huile: true, consigne: "Chauffez l'huile de référence comme indiqué sur le flacon, plongez le testeur et notez la valeur affichée. Elle doit être à 2 points près de la valeur inscrite sur le flacon." },
  { cle: "certificat", libelle: "Certificat d'étalonnage", consigne: "Photographiez le certificat remis par le laboratoire ou le fabricant (révision annuelle)." },
];
const methodesPour = (a: AppareilMesure) => METHODES.filter((x) => x.cle === "certificat" || (a.type === "testeur_huile") === !!x.huile);

function Sondes({ sondes, setSondes, onRetour, recharger }: { sondes: AppareilMesure[]; setSondes: (l: AppareilMesure[]) => void; onRetour: () => void; recharger: () => void }) {
  const { api, profil } = useContexte();
  const toast = useToast();
  const [verifier, setVerifier] = useState<AppareilMesure | null>(null);
  const [ajout, setAjout] = useState(false);
  const [nom, setNom] = useState(""); const [type, setType] = useState<AppareilMesure["type"]>("sonde"); const [numero, setNumero] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  if (verifier) return <FormVerification a={verifier} onAnnuler={() => setVerifier(null)} onFait={(conforme, methode, valeur, reference) => {
    setSondes(sondes.map((x) => (x.id === verifier.id ? { ...x, hors_service: !conforme, etat: conforme ? "a_jour" : "hors_service",
      dernier: { date: auj(), methode, valeur, reference, conforme, photo: null, document: null, par: profil.nom } } : x)));
    setVerifier(null); toast(conforme ? "Appareil conforme" : "Appareil hors tolérance : retiré du service, action ajoutée");
  }} />;
  return (
    <div className="screen">
      <button className="back" onClick={onRetour}>← Espace PMS</button>
      <h1>Thermomètres et testeur d'huile</h1>
      <p className="hint">Chaque appareil qui sert aux relevés (sondes, thermomètres, testeur d'huile) est vérifié au moins une fois par an. Un appareil hors tolérance ne doit plus servir.</p>
      {!sondes.length && <p className="pill bad">Aucun appareil enregistré : le contrôle annuel ne peut pas être prouvé. Ajoutez vos sondes, thermomètres et testeur d'huile.</p>}
      {sondes.length > 0 && !sondes.some((x) => x.type === "testeur_huile") && <p className="pill warn">Vous mesurez l'huile avec un testeur ? Ajoutez-le aussi : il se vérifie chaque année, comme les thermomètres.</p>}
      {sondes.map((a) => (
        <section key={a.id} className={`card pa-carte ${a.hors_service ? "hs" : ""}`}>
          <div className="pa-tete"><b>{a.nom}</b><Etat e={a.etat} /></div>
          <p className="hint">{LIB_TYPE[a.type]}{a.numero && ` n° ${a.numero}`}
            {a.dernier ? <> · vérifié le {date(a.dernier.date)}{a.dernier.valeur !== null && (a.dernier.methode === "huile_reference"
              ? ` (lu ${a.dernier.valeur} % pour ${a.dernier.reference} %)` : ` (lu ${a.dernier.valeur} °C)`)}{a.dernier.methode === "certificat" && " (certificat)"}</> : " · jamais vérifié"}
            {a.prochaine && !a.hors_service && <> · prochaine avant le <b>{date(a.prochaine)}</b></>}</p>
          {a.hors_service && <p className="pill bad">Hors service : ne plus utiliser pour les relevés</p>}
          <button className="opt sel" onClick={() => setVerifier(a)}>Vérifier</button>
        </section>
      ))}
      {ajout ? (
        <section className="card sm-form">
          <label className="champ-bloc">Nom<input className="champ" value={nom} onChange={(e) => setNom(e.target.value)} placeholder={type === "testeur_huile" ? "Ex. Testo 270" : "Ex. Sonde piquante cuisine"} /></label>
          <div className="opts">{(["sonde", "infrarouge", "enregistreur", "testeur_huile", "autre"] as const).map((t) => (
            <button key={t} className={`opt ${type === t ? "sel" : ""}`} onClick={() => setType(t)}>{{ sonde: "Sonde", infrarouge: "Infrarouge", enregistreur: "Enregistreur", testeur_huile: "Testeur d'huile", autre: "Autre" }[t]}</button>))}</div>
          <label className="champ-bloc">N° de série (facultatif)<input className="champ" value={numero} onChange={(e) => setNumero(e.target.value)} /></label>
          {erreur && <p className="pill bad">{erreur}</p>}
          <div className="opts">
            <button className="opt" onClick={() => setAjout(false)}>Annuler</button>
            <button className="bigbtn" disabled={nom.trim().length < 2} onClick={async () => {
              try { await api.ajouterAppareil(profil.id, nom.trim(), type, numero); setAjout(false); setNom(""); setNumero(""); recharger(); toast("Appareil ajouté"); }
              catch { setErreur("Ajout impossible sans réseau. Réessayez une fois connecté."); }
            }}>Ajouter</button>
          </div>
        </section>
      ) : <button className="opt" onClick={() => { setAjout(true); setErreur(null); }}>+ Ajouter un appareil</button>}
    </div>
  );
}

function FormVerification({ a, onAnnuler, onFait }: { a: AppareilMesure; onAnnuler: () => void; onFait: (conforme: boolean, m: MethodeMesure, v: number | null, ref: number | null) => void }) {
  const { api, site } = useContexte();
  const enregistrer = useEnregistrer();
  const methodes = methodesPour(a);
  const [m, setM] = useState<MethodeMesure>(methodes[0].cle);
  const [valeur, setValeur] = useState("");
  const [refTxt, setRefTxt] = useState("");
  const ref = Number(refTxt.replace(",", "."));
  const refOk = refTxt.trim() !== "" && Number.isFinite(ref) && ref >= BORNES_REFERENCE_HUILE.min && ref <= BORNES_REFERENCE_HUILE.max;
  const huile = m === "huile_reference";
  const unite = huile ? "%" : "°C";
  const [certifOk, setCertifOk] = useState<boolean | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const v = Number(valeur.replace(",", "."));
  const saisie = valeur.trim() !== "" && Number.isFinite(v);
  const lisible = saisie && m !== "certificat" && lecturePlausible(m, v);
  const conforme = m === "certificat" ? certifOk : lisible && (!huile || refOk) ? lectureConforme(m, v, huile ? ref : undefined) : null;
  const manque = huile && !refOk ? "Saisissez la valeur du flacon de référence"
    : m !== "certificat" && !saisie ? "Saisissez la valeur lue"
    : m !== "certificat" && !lisible ? `Valeur impossible : entre ${BORNES_MESURE[m].min} et ${BORNES_MESURE[m].max} ${unite}` : m === "certificat" && certifOk === null ? "Certificat conforme ?" : !photo ? "Prenez la photo" : null;
  return (
    <div className="screen">
      <button className="back" onClick={onAnnuler}>← Annuler</button>
      <h1>Vérifier : {a.nom}</h1>
      <div className="opts">{methodes.map((x) => <button key={x.cle} className={`opt ${m === x.cle ? "sel" : ""}`} onClick={() => { setM(x.cle); setValeur(""); setRefTxt(""); }}>{x.libelle}</button>)}</div>
      <p className="sm-consigne">{METHODES.find((x) => x.cle === m)!.consigne}</p>
      <section className="card sm-form">
        {huile && <label className="champ-bloc">Valeur inscrite sur le flacon de référence (%)<input className="champ" inputMode="decimal" value={refTxt} onChange={(e) => setRefTxt(e.target.value)} placeholder="Ex. 25" /></label>}
        {m !== "certificat" ? (
          <label className="champ-bloc">Valeur affichée ({unite})<input className="champ" inputMode="decimal" value={valeur} onChange={(e) => setValeur(e.target.value)} placeholder={m === "glace" ? "Ex. 0,2" : huile ? "Ex. 24,5" : "Ex. 99,6"} /></label>
        ) : (
          <div className="opts">
            <button className={`opt ${certifOk === true ? "sel" : ""}`} onClick={() => setCertifOk(true)}>Certificat conforme</button>
            <button className={`opt ${certifOk === false ? "sel bad" : ""}`} onClick={() => setCertifOk(false)}>Non conforme</button>
          </div>
        )}
        {conforme !== null && <p className={`pill ${conforme ? "ok" : "bad"}`}>{conforme ? "Dans la tolérance" : "Hors tolérance : l'appareil sera retiré du service"}</p>}
        <ChampPhoto texte={m === "certificat" ? "Photo du certificat" : huile ? "Photo du testeur dans l'huile de référence, valeur lisible" : "Photo de l'appareil dans le bain, valeur lisible"} photo={photo} onPhoto={setPhoto} demo={api.mode === "demo"} />
        <button className="bigbtn" disabled={!!manque || envoi} onClick={async () => {
          setEnvoi(true);
          const chemin = cheminPhoto(site.id, nouvelId(), Date.now());
          await enregistrer({ type: "verification_mesure", id: nouvelId(), appareil_id: a.id, methode: m, valeur: m === "certificat" ? undefined : v, ...(huile ? { reference: ref } : {}), conforme: !!conforme, photo: chemin },
            [{ chemin, blob: photo! }]);
          onFait(!!conforme, m, m === "certificat" ? null : v, huile ? ref : null);
        }}>{manque ?? "Enregistrer"}</button>
      </section>
    </div>
  );
}

/* ---------- Visites et analyses ---------- */
function VisitesTablette({ etat, setEtat, onRetour }: { etat: EtatVisites; setEtat: (e: EtatVisites) => void; onRetour: () => void }) {
  const { api, site, profil } = useContexte();
  const enregistrer = useEnregistrer();
  const toast = useToast();
  const doc = useDocument(api);
  const [nouvelle, setNouvelle] = useState(false);
  const [analysesDe, setAnalysesDe] = useState<Visite | null>(null);
  const piece = (b: Blob | null) => {
    if (!b) return { chemin: undefined, photos: [] };
    const chemin = b.type === "application/pdf" ? `${site.id}/${nouvelId()}.pdf` : cheminPhoto(site.id, nouvelId(), Date.now());
    return { chemin, photos: [{ chemin, blob: b }] };
  };
  const demo = api.mode === "demo";
  if (nouvelle) return (
    <div className="screen">
      <button className="back" onClick={() => setNouvelle(false)}>← Annuler</button>
      <FormVisite photo demo={demo} onAnnuler={() => setNouvelle(false)} onValider={async (v, b) => {
        const { chemin, photos } = piece(b);
        await enregistrer({ type: "visite", visite: v, rapport: chemin }, photos);
        const ajout: Visite = { id: v.id, type: v.type, date_visite: v.date_visite, organisme: v.organisme ?? null, intervenant: v.intervenant ?? null, note: v.note ?? null,
          niveau: v.niveau ?? null, rapport: chemin ?? null, commentaire: v.commentaire ?? null, par: profil.nom,
          ecarts: v.ecarts.map((e, i) => ({ id: `${v.id}-${i}`, titre: e.texte, gravite: e.gravite, statut: "ouverte" as const })),
          analyses: v.analyses.map((a) => ({ ...a, date_prelevement: a.date_prelevement ?? v.date_visite, detail: a.detail ?? null, rapport: chemin ?? null })) };
        const der = v.type === "eurofins" && (!etat.derniere_eurofins || v.date_visite > etat.derniere_eurofins) ? v.date_visite : etat.derniere_eurofins;
        const proch = der ? (() => { const x = new Date(`${der}T12:00:00`); x.setMonth(x.getMonth() + etat.eurofins_mois); return x.toLocaleDateString("sv-SE"); })() : null;
        setEtat({ ...etat, derniere_eurofins: der, prochaine_eurofins: proch, etat_eurofins: !proch ? "jamais" : proch < auj() ? "retard" : "a_jour",
          visites: [ajout, ...etat.visites].sort((a, b2) => b2.date_visite.localeCompare(a.date_visite)) });
        setNouvelle(false);
        toast(v.ecarts.length || v.analyses.some((a) => a.resultat === "non_satisfaisant") ? "Visite enregistrée : les écarts sont dans le plan d'action" : "Visite enregistrée");
      }} />
    </div>
  );
  if (analysesDe) return (
    <div className="screen">
      <button className="back" onClick={() => setAnalysesDe(null)}>← Annuler</button>
      <FormAnalyses visite={analysesDe} photo demo={demo} onAnnuler={() => setAnalysesDe(null)} onValider={async (l, b) => {
        const { chemin, photos } = piece(b);
        await enregistrer({ type: "analyses", visite_id: analysesDe.id, analyses: l, rapport: chemin }, photos);
        setEtat({ ...etat, visites: etat.visites.map((v) => (v.id === analysesDe.id
          ? { ...v, analyses: [...v.analyses, ...l.map((a) => ({ ...a, date_prelevement: a.date_prelevement ?? v.date_visite, detail: a.detail ?? null, rapport: chemin ?? null }))] } : v)) });
        setAnalysesDe(null); toast("Résultats enregistrés");
      }} />
    </div>
  );
  return (
    <div className="screen">
      <button className="back" onClick={onRetour}>← Espace PMS</button>
      <h1>Visites et analyses</h1>
      <doc.Visionneuse />
      <EtatEurofins e={etat} />
      <button className="bigbtn" onClick={() => setNouvelle(true)}>+ Enregistrer une visite</button>
      <ListeVisites visites={etat.visites} ouvrir={(c) => doc.ouvrir(c, c.endsWith(".pdf") ? "application/pdf" : "image/webp")} onAnalyses={setAnalysesDe} />
    </div>
  );
}

/* ---------- Classeur des documents ---------- */
function DocumentsTablette({ classeur, recharger, onRetour }: { classeur: ClasseurSite; recharger: () => void; onRetour: () => void }) {
  const { api, site } = useContexte();
  const enregistrer = useEnregistrer();
  const toast = useToast();
  const fiche = useFiche(api);
  const [types, setTypes] = useState<TypeDocument[]>([]);
  const [form, setForm] = useState<{ remplace: DocumentPms | null } | null>(null);
  const [archives, setArchives] = useState<DocumentArchive[] | null>(null);
  const [local, setLocal] = useState<ClasseurSite>(classeur);
  useEffect(() => { api.typesDocuments().then(setTypes).catch(() => {}); }, [api]);
  useEffect(() => setLocal(classeur), [classeur]);
  if (form) return (
    <div className="screen">
      <button className="back" onClick={() => setForm(null)}>← Annuler</button>
      <FormDocument types={types} remplace={form.remplace} photo demo={api.mode === "demo"} niveau="site" onAnnuler={() => setForm(null)} onValider={async (d, b) => {
        const chemin = b.type === "application/pdf" ? `${site.id}/${nouvelId()}.pdf` : cheminPhoto(site.id, nouvelId(), Date.now());
        await enregistrer({ type: "document_pms", document: d, fichier: chemin }, [{ chemin, blob: b }]);
        const t = types.find((x) => x.cle === d.type_cle)!;
        const ajout: DocumentPms = { id: d.id, groupe: false, type_cle: d.type_cle, type: t.libelle, rubrique: t.rubrique, titre: d.titre, fichier: chemin,
          expire_le: d.expire_le ?? null, personne: d.personne ?? null, par: null, at: new Date().toISOString(), etat: "a_jour" };
        const docs = [...local.documents.filter((x) => x.id !== d.remplace), ajout];
        setLocal({ documents: docs, attendus: local.attendus.map((a) => (a.cle === d.type_cle ? { ...a, present: true } : a)) });
        setForm(null); toast("Document enregistré"); window.setTimeout(recharger, 2500);
      }} />
    </div>
  );
  return (
    <div className="screen">
      <button className="back" onClick={onRetour}>← Espace PMS</button>
      <h1>Documents du PMS</h1>
      <p className="hint">Tout ce qu'un contrôleur peut demander, au même endroit. Les documents s'ouvrent même sans réseau une fois consultés ou gardés sur la tablette.</p>
      <fiche.Vue />
      <Attendus c={local} />
      <button className="bigbtn" onClick={() => setForm({ remplace: null })}>+ Ajouter un document</button>
      <ListeClasseur docs={local.documents} ouvrir={fiche.ouvrir} peutModifier={(d) => !d.groupe} onRemplacer={(d) => setForm({ remplace: d })}
        onRetirer={async (d) => { await enregistrer({ type: "document_archive", document_id: d.id }); setLocal({ ...local, documents: local.documents.filter((x) => x.id !== d.id) });
          toast("Document retiré (archivé)"); window.setTimeout(recharger, 2500); }} />
      {archives ? <><h3>Archives</h3><ListeArchives l={archives} ouvrir={fiche.ouvrir} /></>
        : <button className="lien" onClick={() => api.documentsArchives(site.id).then(setArchives).catch(() => setArchives([]))}>Voir les anciennes versions</button>}
    </div>
  );
}
