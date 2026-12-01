"use client";

import { Button } from "@codegouvfr/react-dsfr/Button";
import { useEffect, useId, useRef, useState } from "react";

import styles from "./InviterWebinaireMenu.module.css";

interface InviterWebinaireMenuProps {
  disabled?: boolean;
  /** Webinaires à venir du territoire, `undefined` tant qu'on ne les connaît pas. */
  nbWebinairesAVenir?: number;
  onOrganiser: () => void;
}

const texteWebinairesAVenir = (nombre: number) =>
  nombre === 0
    ? "Aucun webinaire à venir sur votre territoire"
    : `${nombre} webinaire${nombre > 1 ? "s" : ""} à venir bientôt sur votre territoire`;

export function InviterWebinaireMenu({ disabled, nbWebinairesAVenir, onOrganiser }: InviterWebinaireMenuProps) {
  const [ouvert, setOuvert] = useState(false);
  const conteneurRef = useRef<HTMLDivElement>(null);
  const panneauId = useId();

  useEffect(() => {
    if (!ouvert) return;
    const fermerSiExterieur = (event: MouseEvent) => {
      if (!conteneurRef.current?.contains(event.target as Node)) setOuvert(false);
    };
    const fermerEchap = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOuvert(false);
      conteneurRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    };
    document.addEventListener("mousedown", fermerSiExterieur);
    document.addEventListener("keydown", fermerEchap);
    return () => {
      document.removeEventListener("mousedown", fermerSiExterieur);
      document.removeEventListener("keydown", fermerEchap);
    };
  }, [ouvert]);

  useEffect(() => {
    if (disabled) setOuvert(false);
  }, [disabled]);

  return (
    <div className={styles.menu} ref={conteneurRef}>
      <Button
        priority="secondary"
        iconId="ri-calendar-event-line"
        iconPosition="right"
        disabled={disabled}
        title={disabled ? "Sélectionnez au moins un CFA" : undefined}
        aria-expanded={ouvert}
        aria-controls={ouvert ? panneauId : undefined}
        onClick={() => setOuvert((valeur) => !valeur)}
      >
        Inviter à un webinaire
      </Button>
      {ouvert && (
        <div id={panneauId} className={styles.panneau}>
          <Button
            priority="secondary"
            iconId="ri-calendar-todo-line"
            iconPosition="right"
            className={styles.pleineLargeur}
            disabled
            title="Disponible prochainement"
          >
            Inviter à un webinaire existant
          </Button>
          {nbWebinairesAVenir !== undefined && (
            <p className={styles.compte}>{texteWebinairesAVenir(nbWebinairesAVenir)}</p>
          )}
          <p className={styles.ou}>ou</p>
          <Button
            priority="secondary"
            iconId="ri-calendar-event-line"
            iconPosition="right"
            className={styles.pleineLargeur}
            onClick={() => {
              setOuvert(false);
              onOrganiser();
            }}
          >
            Organiser un nouveau webinaire
          </Button>
        </div>
      )}
    </div>
  );
}
