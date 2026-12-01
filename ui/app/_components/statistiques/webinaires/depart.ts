import type { WebinaireModele } from "shared/constants/webinaires";
import type { CfaListe } from "shared/models/data/nationalStats.model";

import { cfaListeUrl } from "../cfaListes";
import type { StatsScope } from "../hooks/useStatsQueries";

const WEBINAIRE_TUNNEL_URL = "/suivi-des-indicateurs/webinaires/nouveau";

const CLE_DEPART = "tba:webinaire-tunnel:depart";

/** Ce que le tunnel reçoit de la page d'où l'on part : CFA sélectionnés, liste d'origine et filtres de l'URL. */
export interface DepartTunnelWebinaire {
  ids: string[];
  liste?: CfaListe;
  /** Filtres de l'URL (`?territoire=…`), pour revenir sur la même vue. */
  query: string;
}

export const DEPART_VIDE: DepartTunnelWebinaire = { ids: [], query: "" };

/** Garde le départ pour le tunnel (effacé à son ouverture) puis y mène : aucune donnée n'est stockée côté serveur. */
export function ouvrirTunnelWebinaire(router: { push: (url: string) => void }, depart: DepartTunnelWebinaire) {
  try {
    sessionStorage.setItem(CLE_DEPART, JSON.stringify(depart));
  } catch {
    // Stockage indisponible : le tunnel démarre sans sélection.
  }
  router.push(WEBINAIRE_TUNNEL_URL);
}

/** Lit le départ laissé par la page précédente ; `null` quand il n'y en a pas (accès direct, rechargement). */
export function lireDepartTunnelWebinaire(): DepartTunnelWebinaire | null {
  try {
    const brut = sessionStorage.getItem(CLE_DEPART);
    if (!brut) return null;
    const depart = JSON.parse(brut) as Partial<DepartTunnelWebinaire>;
    if (!Array.isArray(depart.ids) || typeof depart.query !== "string") return null;
    return {
      ids: depart.ids.filter((id): id is string => typeof id === "string"),
      liste: depart.liste,
      query: depart.query,
    };
  } catch {
    return null;
  }
}

export function effacerDepartTunnelWebinaire() {
  try {
    sessionStorage.removeItem(CLE_DEPART);
  } catch {
    // Rien à effacer si le stockage est indisponible.
  }
}

const MODELE_PAR_LISTE: Partial<Record<CfaListe, WebinaireModele>> = {
  a_acquerir: "inviter_nouveaux_cfa",
  a_mobiliser: "mobiliser_premiere_collaboration",
  a_relancer: "relancer_cfa_peu_actifs",
};

/** Modèle présélectionné selon la liste d'origine ; aucun pour « à compléter » ou un départ hors liste. */
export const modeleDepuisListe = (liste?: CfaListe): WebinaireModele | null =>
  (liste && MODELE_PAR_LISTE[liste]) || null;

/** Page d'où l'on est parti : la liste de déploiement, sinon le suivi des CFA, sur le même territoire. */
export const urlDeSortieTunnel = ({ liste, query }: Pick<DepartTunnelWebinaire, "liste" | "query">) =>
  liste ? cfaListeUrl(liste, query) : `/suivi-des-indicateurs/cfa${query}`;

/** Territoire consulté au départ, tel que l'attendent les routes territoriales : France sans filtre de l'URL. */
export function scopeDepuisQuery(query: string): StatsScope {
  const params = new URLSearchParams(query);
  const territoire = params.get("territoire");
  if (!territoire || territoire === "france") return { national: true };
  const departement = params.get("departement");
  return departement ? { region: territoire, departement } : { region: territoire };
}
