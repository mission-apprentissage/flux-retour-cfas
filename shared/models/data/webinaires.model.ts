import type { CreateIndexesOptions, IndexSpecification } from "mongodb";
import { z } from "zod";
import { zObjectId } from "zod-mongodb-schema";

const collectionName = "webinaires";

const indexes: [IndexSpecification, CreateIndexesOptions][] = [
  [{ "cfa_invites.organisme_id": 1, date_debut: 1 }, { name: "cfa_invites_organisme_id_date_debut" }],
  [{ date_debut: 1, "territoire.region": 1, "territoire.departement": 1 }, { name: "date_debut_territoire" }],
];

const zWebinaire = z.object({
  _id: zObjectId,
  titre: z.string({ description: "Titre du webinaire, repris dans l'invitation" }),
  modele: z
    .enum(["inviter_nouveaux_cfa", "mobiliser_premiere_collaboration", "relancer_cfa_peu_actifs", "sans_modele"])
    .describe("Modèle de webinaire choisi par l'organisateur"),
  date_debut: z.date({ description: "Début du webinaire" }),
  date_fin: z.date({ description: "Fin du webinaire" }),
  lien_visio: z.string({ description: "Lien de la salle de visioconférence" }),
  visio_room_id: z.string({ description: "Identifiant de la salle créée par l'API Visio" }).nullish(),
  territoire: z
    .object({
      region: z.string({ description: "Code région du territoire de l'organisateur" }).nullish(),
      departement: z.string({ description: "Code département du territoire de l'organisateur" }).nullish(),
    })
    .describe("Territoire du webinaire : celui de la DREETS ou de la DDETS organisatrice"),
  organisateur: z
    .object({
      user_id: zObjectId.describe("Utilisateur qui organise le webinaire"),
      organisation_id: zObjectId.describe("Organisation de l'organisateur"),
    })
    .describe("Agent qui a créé le webinaire"),
  cfa_invites: z
    .array(
      z.object({
        organisme_id: zObjectId.describe("CFA invité"),
        invite_at: z.date({ description: "Date d'envoi de l'invitation" }),
      })
    )
    .describe("CFA invités au webinaire"),
  created_at: z.date(),
  updated_at: z.date(),
});

export type IWebinaire = z.output<typeof zWebinaire>;

export default { zod: zWebinaire, indexes, collectionName };
