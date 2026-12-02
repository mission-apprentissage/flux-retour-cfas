"use client";

import { type ReactNode, useId } from "react";

interface ChampProps {
  /** Identifiant du champ : `webinaire-<champ>`, pour y replacer le focus après un « Continuer » refusé. */
  champ: string;
  label: string;
  erreur?: string;
  indication?: ReactNode;
  children: (props: { id: string; className: string; "aria-describedby": string | undefined }) => ReactNode;
}

/** Champ de formulaire du tunnel : libellé, indication, message d'erreur relié au champ. */
export function Champ({ champ, label, erreur, indication, children }: ChampProps) {
  const base = useId();
  const id = `webinaire-${champ}`;
  const erreurId = `${base}-erreur`;
  return (
    <div className={`fr-input-group ${erreur ? "fr-input-group--error" : ""}`}>
      <label className="fr-label" htmlFor={id}>
        {label}
        {indication && <span className="fr-hint-text">{indication}</span>}
      </label>
      {children({
        id,
        className: `fr-input ${erreur ? "fr-input--error" : ""}`,
        "aria-describedby": erreur ? erreurId : undefined,
      })}
      {erreur && (
        <p id={erreurId} className="fr-error-text">
          {erreur}
        </p>
      )}
    </div>
  );
}
