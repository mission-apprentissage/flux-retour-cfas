import * as Boom from "@hapi/boom";
import { ObjectId } from "bson";
import express from "express";
import { zUpdateMissionLocaleEffectifOrganisme } from "shared/models/routes/organismes/mission-locale/missions-locale.api";
import { z } from "zod";

import { enregistrerActiviteOrganisation } from "@/common/actions/organisations-activite.actions";
import {
  setEffectifMissionLocaleDataFromOrganisme,
  markEffectifNotificationAsRead,
} from "@/common/actions/organismes/mission-locale.actions";
import { getOrganismeById } from "@/common/actions/organismes/organismes.actions";
import type { AuthContext } from "@/common/model/internal/AuthContext";
import objectIdSchema from "@/common/validation/objectIdSchema";
import { OrganismeLocals, returnResult, RouteHandler } from "@/http/middlewares/helpers";
import validateRequestMiddleware from "@/http/middlewares/validateRequestMiddleware";

export default () => {
  const router = express.Router();

  router.put(
    "/effectif/:id",
    validateRequestMiddleware({ params: objectIdSchema("id"), body: zUpdateMissionLocaleEffectifOrganisme }),
    returnResult(updateEffectifMissionLocaleData)
  );
  router.put("/effectif/:id/mark-read", returnResult(markNotificationAsRead));

  return router;
};

const updateEffectifMissionLocaleData: RouteHandler<
  OrganismeLocals,
  { id: ObjectId },
  unknown,
  z.infer<typeof zUpdateMissionLocaleEffectifOrganisme>
> = async (req, { locals }) => {
  const organisme = await getOrganismeById(locals.organismeId);

  if (!organisme) {
    throw Boom.forbidden("No organisme found for the provided ID");
  }

  const userId = req.user?._id ? new ObjectId(req.user._id) : undefined;
  const ctx = req.user as AuthContext | undefined;
  await enregistrerActiviteOrganisation(ctx, ctx?.organisation_id);
  return await setEffectifMissionLocaleDataFromOrganisme(organisme._id, req.params.id, req.body, userId);
};

const markNotificationAsRead: RouteHandler<OrganismeLocals> = async (req, { locals }) => {
  const effectifId = req.params.id;

  if (!ObjectId.isValid(effectifId)) {
    throw Boom.badRequest("Invalid effectif ID");
  }

  const organisme = await getOrganismeById(locals.organismeId);

  if (!organisme) {
    throw Boom.forbidden("No organisme found for the provided ID");
  }

  if (!req.user?._id) {
    throw Boom.unauthorized("User not authenticated");
  }

  if (req.user?.impersonating) {
    throw Boom.forbidden("Cannot mark notification as read while impersonating");
  }

  const userId = new ObjectId(req.user._id);
  return await markEffectifNotificationAsRead(organisme._id, new ObjectId(effectifId), userId);
};
