import axios, { isAxiosError } from "axios";
import type { IWebinaireVisio } from "shared/models/data/nationalStats.model";
import { z } from "zod";

import config from "@/config";

type RaisonVisio = NonNullable<IWebinaireVisio["raison"]>;

/** Échec de la création d'une salle ; `raison` est ce qu'on peut dire à l'utilisateur, `statut` sert aux journaux. */
export class ErreurVisio extends Error {
  constructor(
    readonly raison: RaisonVisio,
    readonly statut?: number
  ) {
    super(`Visio : ${raison}${statut ? ` (HTTP ${statut})` : ""}`);
    this.name = "ErreurVisio";
  }
}

const zJeton = z.object({ access_token: z.string().min(1) });
const zSalle = z.object({ id: z.string().min(1), url: z.string().url() });

export const visioEstConfigure = () =>
  Boolean(config.visio.apiUrl && config.visio.clientId && config.visio.clientSecret);

const erreurDepuis = (erreur: unknown): ErreurVisio => {
  if (erreur instanceof ErreurVisio) return erreur;
  if (!isAxiosError(erreur) || !erreur.response) return new ErreurVisio("indisponible");

  const { status, data } = erreur.response;
  const message = typeof data === "object" && data ? JSON.stringify(data).toLowerCase() : "";
  if (status === 403) return new ErreurVisio("domaine_non_autorise", status);
  if (status === 400 && message.includes("user not found")) return new ErreurVisio("utilisateur_inconnu", status);
  return new ErreurVisio("indisponible", status);
};

/**
 * Crée une salle de visioconférence au nom de l'agent, avec l'API externe de La Suite Meet en mode « application
 * déléguée » : un jeton est demandé pour l'adresse de l'agent (envoyée à la DINUM, qui héberge Visio), puis la salle
 * est créée avec les réglages par défaut de l'instance. L'API n'offre pas de suppression : une salle non utilisée
 * reste simplement inutilisée.
 */
export async function creerSalleVisio(emailAgent: string): Promise<{ id: string; lien: string }> {
  const { apiUrl, clientId, clientSecret, timeoutMs } = config.visio;
  if (!apiUrl || !clientId || !clientSecret) throw new ErreurVisio("non_configure");

  const client = axios.create({
    baseURL: `${apiUrl.replace(/\/+$/, "")}/external-api/v1.0/`,
    timeout: timeoutMs,
    redact: ["authorization", "client_secret"],
  });

  try {
    const { data: jeton } = await client.post("application/token/", {
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "client_credentials",
      scope: emailAgent,
    });
    const { access_token } = zJeton.parse(jeton);

    const { data } = await client.post("rooms/", undefined, { headers: { Authorization: `Bearer ${access_token}` } });
    const salle = zSalle.parse(data);
    if (new URL(salle.url).protocol !== "https:") throw new ErreurVisio("indisponible");
    return { id: salle.id, lien: salle.url };
  } catch (erreur) {
    throw erreurDepuis(erreur);
  }
}
