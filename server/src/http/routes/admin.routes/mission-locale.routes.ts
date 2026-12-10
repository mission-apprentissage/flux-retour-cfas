import * as Boom from "@hapi/boom";
import { ObjectId } from "bson";
import express from "express";
import { httpUrlSchema } from "shared/models/data/organisations.model";
import { extensions } from "shared/models/parts/zodPrimitives";
import { z } from "zod";

import {
  activateMissionLocale,
  activateOrganisme,
  getAllMlFromOrganisations,
} from "@/common/actions/admin/mission-locale/mission-locale.admin.actions";
import { enqueueBrevoOrganisationContactSync } from "@/common/actions/brevo/contacts/enqueue-sync";
import { batchInviteUsersToOrganisation } from "@/common/actions/organisations.actions";
import { getMissionsLocales } from "@/common/apis/apiAlternance/apiAlternance";
import { organisationsDb, organismesDb } from "@/common/model/collections";
import { DefaultParams, DefaultQuery, returnResult, RouteHandler } from "@/http/middlewares/helpers";
import { heavyLimiter } from "@/http/middlewares/rateLimit";
import validateRequestMiddleware from "@/http/middlewares/validateRequestMiddleware";

const mlIdSchema = z.string().regex(/^[0-9a-f]{24}$/);
const activateBody = z.object({ date: z.coerce.date(), missionLocaleId: mlIdSchema });
const activateOrganismesBody = z.object({
  date: z.coerce.date(),
  organismes_ids_list: z.array(extensions.objectIdString()),
});
const mlIdParams = z.object({ id: mlIdSchema });
const parametresBody = z.object({ rdv_url: httpUrlSchema.nullable() });
const invitationsBody = z.object({
  emails: z.array(z.string().trim().toLowerCase().email()).min(1).max(50),
});
type AdminHandler<TQuery = DefaultQuery, TParams = DefaultParams, TBody = unknown> = RouteHandler<
  Record<string, unknown>,
  TParams,
  TQuery,
  TBody
>;

export default () => {
  const router = express.Router();

  router.get("/", returnResult(getAllMls));
  router.post("/activate", validateRequestMiddleware({ body: activateBody }), returnResult(activateMLAtDate));
  router.post(
    "/organismes/activate",
    validateRequestMiddleware({ body: activateOrganismesBody }),
    returnResult(activateOrganismeAtDate)
  );

  router.put(
    "/:id/parametres",
    validateRequestMiddleware({ params: mlIdParams, body: parametresBody }),
    returnResult(updateMlParametresAdmin)
  );
  router.post(
    "/:id/membres/invitations",
    heavyLimiter,
    validateRequestMiddleware({ params: mlIdParams, body: invitationsBody }),
    returnResult(inviteMlMembres)
  );

  return router;
};

const getAllMls = async () => {
  // getMissionsLocales lève désormais sur panne : la seule absence possible ici
  // est une liste vide, qui n'a jamais déclenché l'ancienne garde.
  const externalML = await getMissionsLocales();
  if (externalML.length === 0) {
    throw Boom.notFound("Aucune mission locale trouvée");
  }
  const organisationMl = await getAllMlFromOrganisations();

  return organisationMl
    .map((orga) => ({ organisation: orga, externalML: externalML.find((ml) => ml.id === orga.ml_id) }))
    .filter((ml) => ml.externalML);
};

const activateMLAtDate: AdminHandler<DefaultQuery, DefaultParams, z.infer<typeof activateBody>> = async ({ body }) => {
  const { date, missionLocaleId } = body;
  const result = await activateMissionLocale(new ObjectId(missionLocaleId), date);
  // La ML devient active : son contact générique Brevo doit le refléter.
  // L'enqueue est posé ici, et non dans `activateMissionLocale`, car celle-ci est
  // aussi appelée en boucle sur toutes les ML activées par
  // `updateMissionLocaleEffectifSnapshot` — ce qui enfilerait des centaines de
  // jobs de synchro à chaque passage.
  await enqueueBrevoOrganisationContactSync(new ObjectId(missionLocaleId));
  return result;
};

export const activateOrganismeAtDate: AdminHandler<
  DefaultQuery,
  DefaultParams,
  z.infer<typeof activateOrganismesBody>
> = async (req) => {
  const { date, organismes_ids_list } = req.body;

  const organismes = await organismesDb()
    .find({
      _id: { $in: organismes_ids_list.map((id) => new ObjectId(id)) },
    })
    .toArray();

  if (!organismes.length) {
    throw Boom.notFound(`No Organisations found for ids: ${organismes_ids_list.join(", ")}`);
  }

  for (const organisme of organismes) {
    await activateOrganisme(new Date(date), organisme._id);
  }
};

const updateMlParametresAdmin: AdminHandler<
  DefaultQuery,
  z.infer<typeof mlIdParams>,
  z.infer<typeof parametresBody>
> = async (req) => {
  const id = req.params.id;
  const { rdv_url } = req.body;

  const result = await organisationsDb().updateOne(
    { _id: new ObjectId(id), type: "MISSION_LOCALE" },
    { $set: { rdv_url } }
  );

  if (result.matchedCount === 0) {
    throw Boom.notFound(`No Mission Locale found for id: ${id}`);
  }

  return { rdv_url };
};

const inviteMlMembres: AdminHandler<DefaultQuery, z.infer<typeof mlIdParams>, z.infer<typeof invitationsBody>> = async (
  req
) => {
  const ml = await organisationsDb().findOne({ _id: new ObjectId(req.params.id), type: "MISSION_LOCALE" });
  if (!ml) {
    throw Boom.notFound(`No Mission Locale found for id: ${req.params.id}`);
  }
  return batchInviteUsersToOrganisation(req.user, req.body.emails, ml._id);
};
