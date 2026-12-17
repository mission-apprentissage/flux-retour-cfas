"use client";

import Button from "@codegouvfr/react-dsfr/Button";
import Image from "next/image";
import { ReactNode } from "react";

import { useVideoPause } from "../../_hooks/useVideoPause";

import styles from "./base-hero-section.module.scss";
import { PauseButton } from "./PauseButton";

const VARIANTES = {
  cfa: {
    titleBlock: `${styles.titleBlock} ${styles.titleBlockCfa}`,
    dashboardPreviewContainer: `${styles.dashboardPreviewContainer} ${styles.dashboardPreviewContainerCfa}`,
  },
  "mission-locale": {
    titleBlock: styles.titleBlock,
    dashboardPreviewContainer: `${styles.dashboardPreviewContainer} ${styles.dashboardPreviewContainerMissionLocale}`,
  },
};

export function Surligne({ children }: { children: ReactNode }) {
  return <span className={styles.titleHighlight}>{children}</span>;
}

interface BaseHeroSectionProps {
  variante: keyof typeof VARIANTES;
  titre: ReactNode;
  sousTitre: string;
  lienInscription: string;
  libelleInscription: string;
  idDescriptionVideo: string;
}

export function BaseHeroSection({
  variante,
  titre,
  sousTitre,
  lienInscription,
  libelleInscription,
  idDescriptionVideo,
}: BaseHeroSectionProps) {
  const { isPaused, togglePause, videoRef } = useVideoPause();
  const classes = VARIANTES[variante];

  return (
    <section className={styles.section}>
      <div className={classes.titleBlock}>
        <h1 className={styles.title}>{titre}</h1>
        <p className={styles.subtitle}>{sousTitre}</p>
      </div>
      <div className={styles.heroBlock}>
        <div className={styles.figuresBand} aria-hidden="true">
          <Image
            unoptimized
            src="/images/home/hero-cfa-figure.png"
            alt=""
            width={177}
            height={150}
            priority
            className={styles.cfaFigure}
          />
          <Image unoptimized src="/images/home/hero-cafe.png" alt="" width={33} height={66} className={styles.cafe} />
          <Image
            unoptimized
            src="/images/home/hero-plante.png"
            alt=""
            width={73}
            height={100}
            className={styles.plante}
          />
          <Image
            unoptimized
            src="/images/home/hero-ml-figure.png"
            alt=""
            width={184}
            height={146}
            priority
            className={styles.mlFigure}
          />
        </div>
        <div className={styles.cta}>
          <Button iconId="fr-icon-arrow-right-line" iconPosition="right" linkProps={{ href: lienInscription }}>
            {libelleInscription}
          </Button>
        </div>
        <div className={classes.dashboardPreviewContainer}>
          <div className={styles.dashboardPreviewMedia}>
            <video
              ref={videoRef}
              className={styles.dashboardPreview}
              width={996}
              height={560}
              poster="/videos/hero-v2-poster.webp"
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
              aria-label="Aperçu animé du Tableau de bord pour les CFA et les Missions Locales"
              aria-describedby={idDescriptionVideo}
            >
              <source src="/videos/hero-v2.webm" type="video/webm" />
              <source src="/videos/hero-v2.mp4" type="video/mp4" />
            </video>
            <p id={idDescriptionVideo} className={styles.srOnly}>
              Démonstration sans son : interface du Tableau de bord, d’abord côté CFA avec la liste des effectifs et le
              démarrage d’une collaboration, puis côté Mission Locale avec la liste des dossiers prioritaires et la
              fiche navette partagée.
            </p>
            <PauseButton isPaused={isPaused} togglePause={togglePause} className={styles.pauseButtonFlottant} />
          </div>
        </div>
      </div>
    </section>
  );
}
