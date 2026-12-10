import { BaseHeroSection, Surligne } from "../../_components/shared/BaseHeroSection";

export function HeroSection() {
  return (
    <BaseHeroSection
      variante="mission-locale"
      titre={
        <>
          L’outil de <Surligne>repérage</Surligne> des jeunes en <Surligne>difficulté en apprentissage</Surligne> et de{" "}
          <Surligne>collaboration avec les CFA.</Surligne> Soutenons l’insertion des apprentis.
        </>
      }
      sousTitre="Pour les Missions Locales"
      lienInscription="/auth/inscription/missions_locales"
      libelleInscription="Accéder au Tableau de bord"
      idDescriptionVideo="hero-ml-video-description"
    />
  );
}
