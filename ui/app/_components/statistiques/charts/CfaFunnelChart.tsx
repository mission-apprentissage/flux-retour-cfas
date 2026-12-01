import styles from "./CfaFunnelChart.module.css";

const COULEURS = [
  "var(--blue-france-950-100)",
  "var(--blue-france-850-200)",
  "var(--blue-france-main-525)",
  "var(--blue-france-sun-113-625)",
];
const COLONNES = [styles.colonne1, styles.colonne2, styles.colonne3, styles.colonne4];
const HAUTEUR_MAX = 120;
const HAUTEUR_MIN = 4;

interface CfaFunnelChartProps {
  /** Une valeur par colonne, de la plus large à la plus étroite. */
  valeurs: ReadonlyArray<number | undefined>;
}

/** Les chiffres sont répétés sous le graphique : il reste purement visuel. */
export function CfaFunnelChart({ valeurs }: CfaFunnelChartProps) {
  const max = Math.max(0, ...valeurs.map((valeur) => valeur ?? 0));

  return (
    <svg className={styles.chart} aria-hidden="true" focusable="false">
      {valeurs.map((valeur, index) => {
        const hauteur = valeur && max > 0 ? Math.max(HAUTEUR_MIN, Math.round((HAUTEUR_MAX * valeur) / max)) : 0;
        return (
          <rect
            key={index}
            className={COLONNES[index]}
            y={(HAUTEUR_MAX - hauteur) / 2}
            height={hauteur}
            style={{ fill: COULEURS[index] }}
          />
        );
      })}
    </svg>
  );
}
