// Notifications des minuteurs (refroidissement, remise en température) sur les appareils du restaurant, même verrouillés.
// Appelée chaque minute par la planification de la base (0049), avec la clé du coffre : seule la base peut la déclencher.
// Les clés d'envoi (VAPID) sont créées ici au premier appel et rangées dans le coffre : elles ne passent jamais par personne.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

async function cles(): Promise<{ publique: string; privee: string }> {
  const { data } = await sb.rpc("cles_push");
  if (data?.publique && data?.privee) return data;
  const k = webpush.generateVAPIDKeys();
  await sb.rpc("enregistrer_cles_push", { p_publique: k.publicKey, p_privee: k.privateKey });
  const { data: d2 } = await sb.rpc("cles_push");   // relue : si deux appels se sont croisés, c'est la première qui compte
  return d2;
}

Deno.serve(async (req) => {
  const { data: autorise } = await sb.rpc("verifier_cle_alertes", { p_cle: req.headers.get("x-cle-alertes") });
  if (autorise !== true) return Response.json({ erreur: "Appel non autorisé" }, { status: 401 });

  const k = await cles();
  if (new URL(req.url).searchParams.get("mode") === "init") return Response.json({ publique: k.publique });
  webpush.setVapidDetails("mailto:alertes@hollysdiner.fr", k.publique, k.privee);

  const { data: dues, error } = await sb.rpc("prendre_notifications_minuteurs");
  if (error) return Response.json({ erreur: error.message }, { status: 500 });
  if (!dues?.length) return Response.json({ envoyees: 0 });

  const sites = [...new Set(dues.map((d: { site_id: string }) => d.site_id))];
  const { data: abonnes } = await sb.from("push_abonnements").select("endpoint, site_id, p256dh, auth").in("site_id", sites);
  let envoyees = 0, echecs = 0;
  const perimes: string[] = [];
  for (const d of dues as { minuteur: string; site_id: string; moment: string; libelle: string; type: string }[]) {
    const corps = d.moment === "sonnerie" ? "C'est l'heure : prenez la température." : "Heure limite proche : prenez la température maintenant.";
    const message = JSON.stringify({ titre: d.libelle, corps, tag: `minuteur-${d.minuteur}`, moment: d.moment });
    for (const a of (abonnes ?? []).filter((x) => x.site_id === d.site_id)) {
      try {
        await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, message,
          { TTL: 15 * 60, urgency: "high", topic: d.minuteur.replace(/-/g, "").slice(0, 32) });
        envoyees++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) perimes.push(a.endpoint);   // appareil désabonné ou app désinstallée
        else echecs++;
      }
    }
  }
  if (perimes.length) await sb.from("push_abonnements").delete().in("endpoint", perimes);
  return Response.json({ envoyees, echecs, retires: perimes.length });
});
