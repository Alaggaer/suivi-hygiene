/**
 * Sonnerie des minuteurs (retour du pilote de Plaisir : « il manque une sonnerie pour dire que c'est terminé »).
 *
 * Sur tablette, le navigateur coupe le son tant que personne n'a touché l'écran : le contexte audio est donc
 * créé et réveillé au premier toucher, puis réutilisé. Un écran éteint ralentit aussi les minuteurs : tant qu'un
 * minuteur tourne, on demande à garder l'écran allumé.
 */
let ctx: AudioContext | null = null;

function contexte(): AudioContext | null {
  try {
    ctx = ctx ?? new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch { return null; }
}

/** À appeler une fois au démarrage : déverrouille le son au premier toucher (et à chaque retour sur l'app). */
export function preparerSon() {
  const f = () => { contexte(); };
  window.addEventListener("pointerdown", f, { capture: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) contexte(); });
}

function ton(c: AudioContext, freq: number, debut: number, duree: number, volume: number) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = "square"; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, debut);
  g.gain.exponentialRampToValueAtTime(volume, debut + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, debut + duree);
  o.connect(g); g.connect(c.destination);
  o.start(debut); o.stop(debut + duree + 0.05);
}

/** Un motif de sonnerie (≈ 1 s) : trois bips montants, bien audibles en cuisine, et une vibration. */
export function sonner() {
  const c = contexte();
  if (c) {
    const t = c.currentTime + 0.05;
    [880, 1175, 1568].forEach((f, i) => ton(c, f, t + i * 0.28, 0.24, 0.5));
  }
  try { navigator.vibrate?.([300, 120, 300, 120, 300]); } catch { /* pas de vibreur */ }
}

/** Un seul bip discret (information, pas une alarme). */
export function bip() {
  const c = contexte();
  if (c) ton(c, 880, c.currentTime + 0.02, 0.25, 0.25);
}

/** Garde l'écran allumé tant que `actif` est vrai (minuteur en cours). Sans effet si le navigateur ne le permet pas. */
let verrou: { release: () => Promise<void> } | null = null;
export async function garderEcranAllume(actif: boolean) {
  try {
    const wl = (navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    if (actif && !verrou && wl) verrou = await wl.request("screen");
    if (!actif && verrou) { await verrou.release(); verrou = null; }
  } catch { verrou = null; }
}
