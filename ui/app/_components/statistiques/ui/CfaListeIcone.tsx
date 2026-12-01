import type { CfaListe } from "shared/models/data/nationalStats.model";

import { cfaListeDefinition } from "../cfaListes";

import styles from "./CfaListeIcone.module.css";

/** Pastille colorée de la liste, reprise sur la carte du déploiement et sur le titre de sa page. */
export function CfaListeIcone({ liste, grande }: { liste: CfaListe; grande?: boolean }) {
  return (
    <span
      className={`${styles.icone} ${styles[liste]} ${grande ? styles.grande : ""} ${cfaListeDefinition(liste).icone}`}
      aria-hidden="true"
    />
  );
}
