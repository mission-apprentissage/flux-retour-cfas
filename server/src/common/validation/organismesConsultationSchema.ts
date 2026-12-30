import { zOrganisme } from "shared/models/data/organismes.model";
import { z } from "zod";

const LIMIT_MAX = 100_000;
const PAGE_MAX = 100_000;
const VALEURS_IN_MAX = 100;

const filtre = <T extends z.ZodTypeAny>(valeur: T) =>
  z
    .union([valeur, z.strictObject({ $eq: valeur }), z.strictObject({ $in: z.array(valeur).max(VALEURS_IN_MAX) })])
    .optional();

const filtresSchema = z.strictObject({
  uai: filtre(z.string()),
  siret: filtre(z.string()),
  nom: filtre(z.string()),
  nature: filtre(zOrganisme.shape.nature.unwrap()),
  reseaux: filtre(z.string()),
  est_dans_le_referentiel: filtre(zOrganisme.shape.est_dans_le_referentiel.unwrap()),
  ferme: filtre(z.boolean()),
});

const parseJson = (valeur: string, ctx: z.RefinementCtx): unknown => {
  try {
    return JSON.parse(valeur);
  } catch {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "JSON invalide" });
    return z.NEVER;
  }
};

export const organismesConsultationSchema = {
  query: z.string().default("{}").transform(parseJson).pipe(filtresSchema),
  page: z.coerce.number().int().min(1).max(PAGE_MAX).default(1),
  limit: z.coerce.number().int().min(1).max(LIMIT_MAX).default(50),
};
