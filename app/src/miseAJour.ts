// Mise à jour de l'app sur une tablette restée ouverte en permanence.
// Le service worker installe la nouvelle version en arrière-plan. On ne recharge qu'à un moment sans risque :
// - tout seul sur l'écran « Qui êtes-vous ? » (aucune saisie en cours) ;
// - ou quand quelqu'un touche « Mettre à jour » sur l'accueil (bandeau).
// La file d'envoi, les brouillons et les minuteurs sont gardés sur la tablette : rien n'est perdu.
import { useEffect, useState } from "react";

let prete = false;
const abonnes = new Set<(p: boolean) => void>();
const marquer = () => { prete = true; abonnes.forEach((f) => f(true)); };

export function surveillerMisesAJour(intervalleMs = 20 * 60 * 1000) {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  const avaitUnControleur = !!sw.controller;
  sw.addEventListener("controllerchange", () => { if (avaitUnControleur) marquer(); });
  setInterval(() => { sw.getRegistration().then((r) => r?.update()).catch(() => {}); }, intervalleMs);
}

/** Mode démonstration (tests) : simule l'arrivée d'une nouvelle version. */
export function simulerMiseAJour() { marquer(); }

/** Vrai dès qu'une nouvelle version est installée et attend un rechargement. */
export function useMiseAJourPrete(): boolean {
  const [p, setP] = useState(prete);
  useEffect(() => { abonnes.add(setP); setP(prete); return () => { abonnes.delete(setP); }; }, []);
  return p;
}

export function recharger() { prete = false; location.reload(); }

/** Recharge si une nouvelle version est installée. À n'appeler que lorsqu'aucune saisie n'est ouverte. */
export function appliquerMiseAJour(): boolean {
  if (!prete) return false;
  recharger();
  return true;
}
