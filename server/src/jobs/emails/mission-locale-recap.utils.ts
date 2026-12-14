import { ObjectId } from "mongodb";
import { IOrganisationMissionLocale } from "shared/models";

import { organisationsDb, usersMigrationDb } from "@/common/model/collections";

export const listerMissionsLocalesActivees = async () =>
  (await organisationsDb()
    .find(
      {
        type: "MISSION_LOCALE",
        activated_at: { $exists: true },
      },
      {
        projection: {
          _id: 1,
          ml_id: 1,
          nom: 1,
        },
      }
    )
    .toArray()) as IOrganisationMissionLocale[];

export const listerUtilisateursConfirmes = (organisationId: ObjectId) =>
  usersMigrationDb()
    .find(
      {
        organisation_id: organisationId,
        account_status: "CONFIRMED",
      },
      {
        projection: {
          email: 1,
          nom: 1,
          prenom: 1,
        },
      }
    )
    .toArray();
