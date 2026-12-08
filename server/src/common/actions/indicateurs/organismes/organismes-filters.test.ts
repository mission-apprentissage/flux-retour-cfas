import { ObjectId } from "bson";
import { it, expect, describe } from "vitest";

import { buildOrganismePerimetreMongoFilters } from "./organismes-filters";

describe("Filtres Indicateurs", () => {
  describe("buildOrganismePerimetreMongoFilters", () => {
    it("throw an exception when scope is false", () => {
      expect(() => buildOrganismePerimetreMongoFilters(false)).toThrow("Accés refusé");
    });

    it("should return empty filter when scope is true", () => {
      expect(buildOrganismePerimetreMongoFilters(true)).toEqual({});
    });

    it("should support scope restriction by id", () => {
      const id1 = new ObjectId();
      const id2 = new ObjectId();

      const result = buildOrganismePerimetreMongoFilters({ id: { $in: [id1.toString(), id2.toString()] } });
      expect(result).toMatchObject({ _id: { $in: [id1, id2] } });
    });

    it("should support scope restriction by reseau", () => {
      const result = buildOrganismePerimetreMongoFilters({
        reseau: {
          $in: ["ADEN", "AGRI_UNMFREO"],
        },
      });
      expect(result).toEqual({
        reseaux: {
          $in: ["ADEN", "AGRI_UNMFREO"],
        },
      });
    });

    it("should support scope restriction by region", () => {
      const result = buildOrganismePerimetreMongoFilters({
        region: {
          $in: ["10"],
        },
      });
      expect(result).toEqual({
        "adresse.region": {
          $in: ["10"],
        },
      });
    });

    it("should support scope restriction by departement", () => {
      const result = buildOrganismePerimetreMongoFilters({
        departement: {
          $in: ["10"],
        },
      });
      expect(result).toEqual({
        "adresse.departement": {
          $in: ["10"],
        },
      });
    });

    it("should support scope restriction by academie", () => {
      const result = buildOrganismePerimetreMongoFilters({
        academie: {
          $in: ["10"],
        },
      });
      expect(result).toEqual({
        "adresse.academie": {
          $in: ["10"],
        },
      });
    });

    it("should support scope combinaison", () => {
      const result = buildOrganismePerimetreMongoFilters({
        reseau: {
          $in: ["ADEN", "AGRI_UNMFREO"],
        },
        academie: {
          $in: ["10"],
        },
      });
      expect(result).toEqual({
        reseaux: {
          $in: ["ADEN", "AGRI_UNMFREO"],
        },
        "adresse.academie": {
          $in: ["10"],
        },
      });
    });
  });
});
