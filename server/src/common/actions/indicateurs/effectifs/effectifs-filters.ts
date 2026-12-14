import * as Boom from "@hapi/boom";
import { Filter, ObjectId } from "mongodb";
import { PermissionScope, assertUnreachable, entries, getAnneesScolaireListFromDate } from "shared";
import { IEffectif } from "shared/models/data/effectifs.model";

import { EffectifsFiltersTerritoire } from "../../helpers/filters";

export function buildEffectifPerimetreMongoFilters(perimetre: PermissionScope | boolean): Filter<IEffectif> {
  if (perimetre === false) {
    throw Boom.forbidden("Accés refusé");
  }

  if (perimetre === true) {
    return {};
  }

  return entries(perimetre).reduce((acc: Filter<IEffectif>, [key, value]) => {
    switch (key) {
      case "id":
        acc["organisme_id"] = { $in: value.$in.map((v) => new ObjectId(v)) };
        break;
      case "region":
        acc["_computed.organisme.region"] = value;
        break;
      case "departement":
        acc["_computed.organisme.departement"] = value;
        break;
      case "academie":
        acc["_computed.organisme.academie"] = value;
        break;
      case "reseau":
        acc["_computed.organisme.reseaux"] = value;
        break;
      default:
        assertUnreachable(key);
    }

    return acc;
  }, {});
}

const buildFilterDate = (filter: EffectifsFiltersTerritoire) => {
  const value = filter["date"];
  if (!value) {
    return {};
  }
  return { annee_scolaire: { $in: getAnneesScolaireListFromDate(value) } };
};

const buildFilterOrganismeRegions = (filter: EffectifsFiltersTerritoire) => {
  const value = filter["organisme_regions"];
  if (!value) {
    return {};
  }

  return { "_computed.organisme.region": { $in: value } };
};

const buildFilterOrganismeDepartement = (filter: EffectifsFiltersTerritoire) => {
  const value = filter["organisme_departements"];
  if (!value) {
    return {};
  }
  return { "_computed.organisme.departement": { $in: value } };
};

const buildFilterOrganismeAcademies = (filter: EffectifsFiltersTerritoire) => {
  const value = filter["organisme_academies"];
  if (!value) {
    return {};
  }
  return { "_computed.organisme.academie": { $in: value } };
};

const buildFilterOrganismeBassinsEmploi = (filter: EffectifsFiltersTerritoire) => {
  const value = filter["organisme_bassinsEmploi"];
  if (!value) {
    return {};
  }
  return { "_computed.organisme.bassinEmploi": { $in: value } };
};

export function buildEffectifMongoFilters(
  filters: EffectifsFiltersTerritoire,
  perimetre: PermissionScope | boolean
): Filter<IEffectif>[] {
  const perimetreFilter = buildEffectifPerimetreMongoFilters(perimetre);

  const requestedFilter: Filter<IEffectif> = {
    ...buildFilterDate(filters),
    ...buildFilterOrganismeRegions(filters),
    ...buildFilterOrganismeDepartement(filters),
    ...buildFilterOrganismeAcademies(filters),
    ...buildFilterOrganismeBassinsEmploi(filters),
  };
  return [requestedFilter, perimetreFilter];
}
