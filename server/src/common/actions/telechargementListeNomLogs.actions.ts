import { ObjectId } from "mongodb";

import { telechargementListesNominativesLogsDb } from "@/common/model/collections";

export const createTelechargementListeNomLog = async (
  type:
    | "apprenant"
    | "apprenti"
    | "inscritSansContrat"
    | "rupturant"
    | "abandon"
    | "inconnu"
    | "affelnet"
    | "affelnet_concretise"
    | "affelnet_non_concretise"
    | "organismes_sans_effectifs"
    | "organismes_nature_inconnue"
    | "organismes_siret_ferme"
    | "organismes_uai_non_determine"
    | "ml_a_traiter"
    | "ml_traite"
    | "ml_injoignable"
    | "ml_a_traiter_ou_recontacter"
    | "ml_collab_a_traiter_ou_recontacter"
    | "ml_collab_traite"
    | "arml"
    | "ft_a_traiter"
    | "ft_traite"
    | "indicateurs_collaborations"
    | "indicateurs_cfa_contacts",
  elementList: string[],
  date: Date,
  userId: ObjectId,
  organismeId?: ObjectId,
  organisationId?: ObjectId
) => {
  return await telechargementListesNominativesLogsDb().insertOne({
    _id: new ObjectId(),
    type,
    elementList: elementList,
    telechargement_date: date,
    user_id: userId,
    organisme_id: organismeId,
    organisation_id: organisationId,
  });
};
