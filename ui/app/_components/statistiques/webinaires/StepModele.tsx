"use client";

import { useId } from "react";
import { WEBINAIRE_MODELES, WEBINAIRE_MODELES_DEFINITIONS, type WebinaireModele } from "shared/constants/webinaires";

import styles from "./WebinaireTunnel.module.css";

interface StepModeleProps {
  modele: WebinaireModele | null;
  onChoisir: (modele: WebinaireModele) => void;
  /** CFA invitables de chaque modèle, `undefined` tant qu'ils se chargent. */
  compteurs?: Record<WebinaireModele, number>;
}

const pluriel = (nombre: number, singulier: string, pluriel: string) => (nombre > 1 ? pluriel : singulier);

function texteCompteur(modele: WebinaireModele, compteurs?: Record<WebinaireModele, number>) {
  if (!compteurs) return "Calcul en cours…";
  const nombre = compteurs[modele];
  return modele === "sans_modele"
    ? `${nombre.toLocaleString("fr-FR")} ${pluriel(nombre, "CFA éligible", "CFA éligibles")} à la collaboration sur votre territoire`
    : `${nombre.toLocaleString("fr-FR")} CFA dans cette situation`;
}

/** Étape 1, premier écran : le type de webinaire, avec le nombre de CFA concernés sur le territoire de l'organisateur. */
export function StepModele({ modele, onChoisir, compteurs }: StepModeleProps) {
  const aideId = useId();

  return (
    <fieldset className={styles.groupe} aria-describedby={aideId}>
      <legend className={styles.question}>Quel type de webinaire souhaitez-vous organiser ?</legend>
      <p id={aideId} className={styles.aide}>
        Utilisez un de nos modèles prêt à l&apos;emploi pour gagner du temps
      </p>
      {WEBINAIRE_MODELES.map((valeur) => {
        const { titre, description } = WEBINAIRE_MODELES_DEFINITIONS[valeur];
        return (
          <label key={valeur} className={`${styles.carte} ${modele === valeur ? styles.carteChoisie : ""}`}>
            <input
              type="radio"
              name="modele-webinaire"
              className={styles.radio}
              checked={modele === valeur}
              onChange={() => onChoisir(valeur)}
            />
            <span className={styles.texte}>
              <span className={styles.nom}>{titre}</span>
              <span className={styles.nombre}>{texteCompteur(valeur, compteurs)}</span>
              {description && <span>{description}</span>}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
