export const DOMAINE_AUTORISE_HORS_PRODUCTION = "beta.gouv.fr";

export function estAutoriseeHorsProduction(email: string) {
  const domaine = email.trim().toLowerCase().split("@")[1] ?? "";
  return domaine === DOMAINE_AUTORISE_HORS_PRODUCTION || domaine.endsWith(`.${DOMAINE_AUTORISE_HORS_PRODUCTION}`);
}
