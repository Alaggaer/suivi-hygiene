import type { Nouveaute } from "../nouveautes";

/** Fenêtre « Quoi de neuf » après une mise à jour. */
export function Nouveautes({ liste, onFermer }: { liste: Nouveaute[]; onFermer: () => void }) {
  return (
    <div className="nv-fond" role="dialog" aria-label="Quoi de neuf">
      <div className="nv-boite">
        <p className="nv-etiquette">Nouveau dans l'app</p>
        {liste.map((n) => (
          <section key={n.version}>
            <h2>{n.titre}</h2>
            <ul>{n.lignes.map((l, i) => <li key={i}>{l}</li>)}</ul>
            {n.merci && <p className="nv-merci">{n.merci}</p>}
          </section>
        ))}
        <button className="bigbtn" onClick={onFermer}>J'ai compris</button>
      </div>
    </div>
  );
}
