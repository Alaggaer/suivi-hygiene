// Notifications sur l'appareil, même verrouillé (minuteurs). Android : navigateur ou app installée.
// iPhone / iPad : seulement si l'app est ajoutée à l'écran d'accueil (iOS 16.4 et plus).
import type { Api } from "./types";

export type EtatNotifications = "actives" | "a_activer" | "refusees" | "indisponibles" | "iphone_a_installer";

const ios = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installee = () => matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

export function etatNotifications(): EtatNotifications {
  const possible = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!possible) return ios() && !installee() ? "iphone_a_installer" : "indisponibles";
  if (Notification.permission === "denied") return "refusees";
  return Notification.permission === "granted" ? "actives" : "a_activer";
}

function cleEnOctets(b64: string): Uint8Array {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** Abonne l'appareil (demande l'autorisation si besoin : à appeler sur un geste). Sans réseau ou sans service worker : sans effet. */
export async function activerNotifications(api: Api, demander = true): Promise<EtatNotifications> {
  let etat = etatNotifications();
  if (etat === "a_activer" && demander) {
    try { await Notification.requestPermission(); } catch { /* ancien navigateur */ }
    etat = etatNotifications();
  }
  if (etat !== "actives") return etat;
  try {
    const cle = await api.clePushPublique();
    if (!cle) return etat;
    const reg = await navigator.serviceWorker.ready;
    let abo = await reg.pushManager.getSubscription();
    if (!abo) abo = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cleEnOctets(cle) as BufferSource });
    const j = abo.toJSON();
    if (j.endpoint && j.keys?.p256dh && j.keys?.auth) await api.enregistrerPush(j.endpoint, j.keys.p256dh, j.keys.auth);
  } catch { /* réessayé au prochain lancement */ }
  return etat;
}

export const TEXTE_NOTIFICATIONS: Record<EtatNotifications, string> = {
  actives: "Cet appareil sonnera aussi écran verrouillé.",
  a_activer: "Au lancement, autorisez les notifications : cet appareil sonnera aussi écran verrouillé.",
  refusees: "Notifications refusées sur cet appareil : il ne sonnera que s'il reste sur l'app. La tablette de la cuisine sonnera.",
  indisponibles: "Ce navigateur ne permet pas de sonner écran verrouillé. La tablette de la cuisine sonnera.",
  iphone_a_installer: "iPhone : ajoutez l'app à l'écran d'accueil (Partager › Sur l'écran d'accueil) pour sonner écran verrouillé.",
};
