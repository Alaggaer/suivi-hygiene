// Déconnexion manuelle d'un appareil (tablette du restaurant, téléphone du chef, ordinateur du siège).
import type { Api } from "./types";
import { effacerBrouillon } from "./brouillon";
import { CLE_BROUILLON_RECEPTION } from "./screens/ReceptionGuidee";

/** Vide ce qui appartient au restaurant sur cet appareil, coupe ses notifications, puis déconnecte et recharge. */
export async function deconnecterAppareil(api: Api) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const abo = await reg?.pushManager?.getSubscription();
    await abo?.unsubscribe();   // le serveur l'oubliera au prochain envoi (appareil désabonné)
  } catch { /* sans gravité */ }
  for (const k of ["suivi-hygiene:minuteurs", "suivi-hygiene:minuteurs-termines"]) { try { localStorage.removeItem(k); } catch { /* */ } }
  await effacerBrouillon(CLE_BROUILLON_RECEPTION).catch(() => {});
  await api.deconnecter();
  location.reload();
}
