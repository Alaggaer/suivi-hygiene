/**
 * Réduit une photo prise par la tablette avant de la garder : 1280 px de côté max, WebP qualité 0,7
 * (≈ 100-150 Ko au lieu de 3-5 Mo). C'est ce qui garde le coût de stockage bas.
 *
 * Mémoire (retour du pilote de Plaisir : plusieurs photos d'affilée bloquaient la page) : une photo d'appareil de 12 à
 * 50 Mpx décodée en entier occupe 50 à 200 Mo. Sur une tablette modeste, deux ou trois à la suite suffisent pour que le
 * navigateur fige ou recharge la page. On décode donc directement en taille réduite, une photo à la fois, et on libère
 * tout de suite les images intermédiaires.
 */
export const COTE_MAX = 1280;

export function dimensions(l: number, h: number, max = COTE_MAX): { l: number; h: number } {
  const r = Math.min(1, max / Math.max(l, h));
  return { l: Math.round(l * r), h: Math.round(h * r) };
}

/** Une seule compression à la fois, même si l'on enchaîne les photos. */
let file: Promise<unknown> = Promise.resolve();

export function compresserPhoto(fichier: Blob): Promise<Blob> {
  const travail = file.then(() => compresser(fichier), () => compresser(fichier));
  file = travail.catch(() => undefined);
  return travail;
}

async function decoderReduit(fichier: Blob): Promise<ImageBitmap> {
  // Photo d'appareil (plus de ~600 Ko) : décodage directement à 1280 px de large (côté le plus long recalculé ensuite).
  // Le navigateur n'alloue alors que l'image réduite. Repli sur le décodage complet si l'option n'est pas gérée.
  if (fichier.size > 600_000) {
    try { return await createImageBitmap(fichier, { resizeWidth: COTE_MAX, resizeQuality: "medium" }); } catch { /* option non gérée */ }
  }
  return createImageBitmap(fichier);
}

async function compresser(fichier: Blob): Promise<Blob> {
  let img: ImageBitmap | null = null;
  const canvas = document.createElement("canvas");
  try {
    img = await decoderReduit(fichier);
    const { l, h } = dimensions(img.width, img.height);
    canvas.width = l; canvas.height = h;
    canvas.getContext("2d")!.drawImage(img, 0, 0, l, h);
    img.close(); img = null;
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.7));
    // Certains navigateurs ignorent WebP et renvoient du PNG plus lourd : on garde alors le plus léger.
    return blob && blob.size < fichier.size ? blob : fichier;
  } catch {
    return fichier; // format non décodable : on garde l'original plutôt que de perdre la preuve
  } finally {
    img?.close();
    canvas.width = 0; canvas.height = 0;   // libère la mémoire du canvas tout de suite
  }
}
