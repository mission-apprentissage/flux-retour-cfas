import { BaseHeroSection, Surligne } from "../../_components/shared/BaseHeroSection";

export function HeroSection() {
  return (
    <BaseHeroSection
      variante="cfa"
      titre={
        <>
          L’outil de <Surligne>collaboration avec les Missions Locales</Surligne> pour{" "}
          <Surligne>l’accompagnement</Surligne> des <Surligne>jeunes en difficulté</Surligne> pendant un{" "}
          <Surligne>apprentissage</Surligne>.
        </>
      }
      sousTitre="Pour les CFA"
      lienInscription="/auth/inscription/organisme_formation"
      libelleInscription="Commencer à collaborer"
      idDescriptionVideo="hero-cfa-video-description"
    />
  );
}
