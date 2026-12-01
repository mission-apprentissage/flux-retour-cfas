import type { CfaListe } from "shared/models/data/nationalStats.model";

const WEBINAIRE_TUNNEL_URL = "/suivi-des-indicateurs/webinaires/nouveau";

const CLE_DEPART = "tba:webinaire-tunnel:depart";

/** Ce que le tunnel reçoit de la page d'où l'on part : CFA sélectionnés, liste d'origine et filtres de l'URL. */
export interface DepartTunnelWebinaire {
  ids: string[];
  liste?: CfaListe;
  /** Filtres de l'URL (`?territoire=…`), pour revenir sur la même vue. */
  query: string;
}

/** Garde le départ pour le tunnel (effacé à son ouverture) puis y mène : aucune donnée n'est stockée côté serveur. */
export function ouvrirTunnelWebinaire(router: { push: (url: string) => void }, depart: DepartTunnelWebinaire) {
  try {
    sessionStorage.setItem(CLE_DEPART, JSON.stringify(depart));
  } catch {
    // Stockage indisponible : le tunnel démarre sans sélection.
  }
  router.push(WEBINAIRE_TUNNEL_URL);
}
