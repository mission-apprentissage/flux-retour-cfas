import express from "express";

import { organismesDb } from "@/common/model/collections";
import { validateFullZodObjectSchema } from "@/common/utils/validationUtils";
import { organismesConsultationSchema } from "@/common/validation/organismesConsultationSchema";
import { returnResult } from "@/http/middlewares/helpers";

const PROJECTION = {
  _id: 0,
  uai: 1,
  siret: 1,
  nom: 1,
  nature: 1,
  reseaux: 1,
  adresse: 1,
  est_dans_le_referentiel: 1,
  ferme: 1,
} as const;

export default () => {
  const router = express.Router();

  /**
   * Gets organismes paginated list
   * Consumed by Referentiel SIRET-UAI
   */
  router.post(
    "/",
    returnResult(async (req) => {
      const { query, page, limit } = await validateFullZodObjectSchema(req.query, organismesConsultationSchema);

      const organismes = await organismesDb()
        .find(query, { projection: PROJECTION })
        .sort({ _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray();
      const total = await organismesDb().countDocuments(query);

      return {
        organismes,
        pagination: {
          page,
          resultats_par_page: limit,
          nombre_de_page: Math.ceil(total / limit) || 1,
          total,
        },
      };
    })
  );

  return router;
};
