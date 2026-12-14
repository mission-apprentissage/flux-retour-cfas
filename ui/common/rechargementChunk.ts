const CLE_DERNIER_RECHARGEMENT = "tdb:rechargement-chunk";
const DELAI_MIN_ENTRE_RECHARGEMENTS_MS = 60_000;

type Stockage = Pick<Storage, "getItem" | "setItem">;

/** Fichier JS de l'application introuvable : réseau coupé, ou page ouverte avant un déploiement. */
export function estChunkIntrouvable(error: unknown): boolean {
  return error instanceof Error && (error.name === "ChunkLoadError" || /Loading chunk \S+ failed/.test(error.message));
}

/**
 * Un rechargement récupère les fichiers du déploiement en cours. Au plus un par minute,
 * pour ne pas boucler si le réseau reste coupé ; sans stockage disponible, on s'abstient.
 */
export function rechargerSiChunkIntrouvable(
  error: unknown,
  {
    stockage,
    maintenant = Date.now(),
    recharger,
  }: { stockage: Stockage | null; maintenant?: number; recharger: () => void }
): boolean {
  if (!estChunkIntrouvable(error) || !stockage) {
    return false;
  }
  try {
    const dernier = Number(stockage.getItem(CLE_DERNIER_RECHARGEMENT));
    if (dernier && maintenant - dernier < DELAI_MIN_ENTRE_RECHARGEMENTS_MS) {
      return false;
    }
    stockage.setItem(CLE_DERNIER_RECHARGEMENT, String(maintenant));
  } catch {
    return false;
  }
  recharger();
  return true;
}
