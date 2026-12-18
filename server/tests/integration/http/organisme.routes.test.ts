import { strict as assert } from "assert";
import { randomUUID } from "node:crypto";

import { AxiosInstance } from "axiosist";
import { addDays } from "date-fns";
import { ObjectId } from "mongodb";
import { PermissionsOrganisme } from "shared/constants/permissions";
import { IOrganisme } from "shared/models/data/organismes.model";
import { it, expect, describe, beforeEach } from "vitest";

import { createComputedStatutObject } from "@/common/actions/effectifs.statut.actions";
import { effectifsDb, organisationsDb, organismesDb, reseauxDb, usersMigrationDb } from "@/common/model/collections";
import { hashApiKey } from "@/common/utils/cryptoUtils";
import { createSampleEffectif, createRandomFormation } from "@tests/data/randomizedSample";
import { useMongo } from "@tests/jest/setupMongo";
import { useNock } from "@tests/jest/setupNock";
import {
  PermissionsTestConfig,
  commonEffectifsAttributes,
  organismes,
  testPermissions,
  organismesByLabel,
  organismeCibleId,
  profilsPermissionByLabel,
  reseaux,
} from "@tests/utils/permissions";
import {
  RequestAsOrganisationFunc,
  expectForbiddenError,
  expectUnauthorizedError,
  generate,
  id,
  initTestApp,
  testPasswordHash,
} from "@tests/utils/testUtils";

let app: Awaited<ReturnType<typeof initTestApp>>;
let httpClient: AxiosInstance;
let requestAsOrganisation: RequestAsOrganisationFunc;

const permissionsByOrganisation: PermissionsTestConfig<PermissionsOrganisme> = {
  "OF cible": {
    effectifsNominatifs: true,
    indicateursEffectifs: true,
    infoTransmissionEffectifs: true,
    manageEffectifs: true,
    viewContacts: true,
    configurerModeTransmission: true,
  },
  "OF responsable": {
    effectifsNominatifs: true,
    indicateursEffectifs: true,
    infoTransmissionEffectifs: true,
    manageEffectifs: true,
    viewContacts: true,
    configurerModeTransmission: false,
  },
  "OF formateur": {
    effectifsNominatifs: false,
    indicateursEffectifs: false,
    infoTransmissionEffectifs: false,
    manageEffectifs: false,
    viewContacts: false,
    configurerModeTransmission: false,
  },
  "OF non lié": {
    effectifsNominatifs: false,
    indicateursEffectifs: false,
    infoTransmissionEffectifs: false,
    manageEffectifs: false,
    viewContacts: false,
    configurerModeTransmission: false,
  },
  "Tête de réseau même réseau": {
    effectifsNominatifs: false,
    indicateursEffectifs: true,
    infoTransmissionEffectifs: true,
    manageEffectifs: false,
    viewContacts: true,
    configurerModeTransmission: false,
  },
  "Tête de réseau Responsable": {
    effectifsNominatifs: true,
    indicateursEffectifs: true,
    infoTransmissionEffectifs: true,
    manageEffectifs: true,
    viewContacts: true,
    configurerModeTransmission: false,
  },
  "Tête de réseau autre réseau": {
    effectifsNominatifs: false,
    indicateursEffectifs: false,
    infoTransmissionEffectifs: false,
    manageEffectifs: false,
    viewContacts: false,
    configurerModeTransmission: false,
  },
  "DREETS même région": {
    effectifsNominatifs: ["inscritSansContrat", "rupturant", "abandon"],
    indicateursEffectifs: true,
    infoTransmissionEffectifs: true,
    manageEffectifs: false,
    viewContacts: true,
    configurerModeTransmission: false,
  },
  "DREETS autre région": {
    effectifsNominatifs: false,
    indicateursEffectifs: false,
    infoTransmissionEffectifs: true,
    manageEffectifs: false,
    viewContacts: false,
    configurerModeTransmission: false,
  },
  "Conseil Régional même région": {
    effectifsNominatifs: false,
    indicateursEffectifs: false,
    infoTransmissionEffectifs: false,
    manageEffectifs: false,
    viewContacts: false,
    configurerModeTransmission: false,
  },
  "Conseil Régional autre région": {
    effectifsNominatifs: false,
    indicateursEffectifs: false,
    infoTransmissionEffectifs: false,
    manageEffectifs: false,
    viewContacts: false,
    configurerModeTransmission: false,
  },
  "DDETS même département": {
    effectifsNominatifs: ["inscritSansContrat", "rupturant", "abandon"],
    indicateursEffectifs: true,
    infoTransmissionEffectifs: true,
    manageEffectifs: false,
    viewContacts: true,
    configurerModeTransmission: false,
  },
  "DDETS autre département": {
    effectifsNominatifs: false,
    indicateursEffectifs: false,
    infoTransmissionEffectifs: true,
    manageEffectifs: false,
    viewContacts: false,
    configurerModeTransmission: false,
  },
  "Académie même académie": {
    effectifsNominatifs: ["inscritSansContrat", "rupturant", "abandon"],
    indicateursEffectifs: true,
    infoTransmissionEffectifs: true,
    manageEffectifs: false,
    viewContacts: true,
    configurerModeTransmission: false,
  },
  "Académie autre académie": {
    effectifsNominatifs: false,
    indicateursEffectifs: false,
    infoTransmissionEffectifs: true,
    manageEffectifs: false,
    viewContacts: false,
    configurerModeTransmission: false,
  },
  "Opérateur public national": {
    effectifsNominatifs: false,
    indicateursEffectifs: false,
    infoTransmissionEffectifs: false,
    manageEffectifs: false,
    viewContacts: false,
    configurerModeTransmission: false,
  },
  Administrateur: {
    effectifsNominatifs: true,
    indicateursEffectifs: true,
    infoTransmissionEffectifs: true,
    manageEffectifs: true,
    viewContacts: true,
    configurerModeTransmission: true,
  },
};

describe("Routes /organismes/:id", () => {
  useNock();
  useMongo();
  beforeEach(async () => {
    app = await initTestApp();
    httpClient = app.httpClient;
    requestAsOrganisation = app.requestAsOrganisation;
  });
  beforeEach(async () => {
    await organismesDb().insertMany(organismes);
    await reseauxDb().insertMany(reseaux);
  });

  describe("GET /organismes/:id - détail d'un organisme", () => {
    it("Erreur si non authentifié", async () => {
      const response = await httpClient.get(`/api/v1/organismes/${id(1)}`);

      expectUnauthorizedError(response);
    });

    describe("Permissions", () => {
      const publicKeys: (keyof IOrganisme)[] = [
        "_id",
        "siret",
        "uai",
        "ferme",
        "nature",
        "qualiopi",
        "enseigne",
        "raison_sociale",
        "reseaux",
        "adresse",
        "organismesResponsables",
        "organismesFormateurs",
        "fiabilisation_statut",
      ];
      const infoTransmissionEffectifsKeys: (keyof IOrganisme)[] = [
        ...publicKeys,
        "erps",
        "erp_unsupported",
        "first_transmission_date",
        "last_transmission_date",
        "mode_de_transmission",
        "mode_de_transmission_configuration_date",
        "mode_de_transmission_configuration_author_fullname",
      ];
      const manageEffectifsKeys: (keyof IOrganisme)[] = [
        ...infoTransmissionEffectifsKeys,
        "api_key_last4",
        "api_configuration_date",
        "api_siret",
        "api_uai",
      ];

      testPermissions<(keyof IOrganisme)[]>(
        {
          "OF cible": manageEffectifsKeys,
          "OF responsable": manageEffectifsKeys,
          "OF formateur": publicKeys,
          "OF non lié": publicKeys,
          "Tête de réseau même réseau": infoTransmissionEffectifsKeys,
          "Tête de réseau Responsable": manageEffectifsKeys,
          "Tête de réseau autre réseau": publicKeys,
          "DREETS même région": infoTransmissionEffectifsKeys,
          "DREETS autre région": infoTransmissionEffectifsKeys,
          "Conseil Régional même région": publicKeys,
          "Conseil Régional autre région": publicKeys,
          "DDETS même département": infoTransmissionEffectifsKeys,
          "DDETS autre département": infoTransmissionEffectifsKeys,
          "Académie même académie": infoTransmissionEffectifsKeys,
          "Académie autre académie": infoTransmissionEffectifsKeys,
          "Opérateur public national": publicKeys,
          Administrateur: manageEffectifsKeys,
        },
        async (organisation, keys, organisationLabel) => {
          const response = await requestAsOrganisation(organisation, "get", `/api/v1/organismes/${organismeCibleId}`);
          if (keys.length === 0) {
            expect(response.status).toStrictEqual(403);
          } else {
            expect(response.status).toStrictEqual(200);
            const expected = keys.reduce<Record<string, unknown>>(
              (acc, key) => {
                if (organismesByLabel["OF cible"][key] !== undefined) {
                  acc[key] = organismesByLabel["OF cible"][key];
                }

                return acc;
              },
              {
                permissions: permissionsByOrganisation[organisationLabel as keyof typeof permissionsByOrganisation],
              }
            );

            expect(response.data).toMatchObject(JSON.parse(JSON.stringify(expected)));
          }
        }
      );
    });
  });

  describe("GET /organismes/:id/contacts - liste des contacts d'un organisme", () => {
    beforeEach(async () => {
      await Promise.all([
        organisationsDb().insertMany(Object.values(profilsPermissionByLabel)),
        usersMigrationDb().insertMany([
          {
            _id: new ObjectId(),
            account_status: "CONFIRMED",
            password_updated_at: new Date(),
            connection_history: [],
            emails: [],
            created_at: new Date(),
            civility: "Madame",
            nom: "Boucher",
            prenom: "Alice",
            fonction: "Directrice",
            email: "alice@tdb.local",
            telephone: "0102030405",
            password: testPasswordHash,
            has_accept_cgu_version: "v0.1",
            organisation_id: profilsPermissionByLabel["OF cible"]._id,
          },
          {
            _id: new ObjectId(),
            account_status: "CONFIRMED",
            password_updated_at: new Date(),
            connection_history: [],
            emails: [],
            created_at: new Date(),
            civility: "Madame",
            nom: "Jean",
            prenom: "Corinne",
            fonction: "Service administratif",
            email: "corinne@tdb.local",
            telephone: "0102030406",
            password: testPasswordHash,
            has_accept_cgu_version: "v0.1",
            organisation_id: profilsPermissionByLabel["OF cible"]._id,
          },
        ]),
      ]);
    });

    it("Erreur si non authentifié", async () => {
      const response = await httpClient.get(`/api/v1/organismes/${id(1)}/contacts`);

      expectUnauthorizedError(response);
    });

    describe("Permissions", () => {
      testPermissions<boolean>(
        {
          "OF cible": true,
          "OF responsable": true,
          "OF formateur": false,
          "OF non lié": false,
          "Tête de réseau même réseau": true,
          "Tête de réseau Responsable": true,
          "Tête de réseau autre réseau": false,
          "DREETS même région": true,
          "DREETS autre région": false,
          "Conseil Régional même région": false,
          "Conseil Régional autre région": false,
          "DDETS même département": true,
          "DDETS autre département": false,
          "Académie même académie": true,
          "Académie autre académie": false,
          "Opérateur public national": false,
          Administrateur: true,
        },
        async (organisation, allowed, organisationLabel) => {
          const response = await requestAsOrganisation(
            organisation,
            "get",
            `/api/v1/organismes/${organismeCibleId}/contacts`
          );
          if (allowed) {
            expect(response.status).toStrictEqual(200);
            expect(response.data).toStrictEqual([
              {
                _id: expect.any(String),
                created_at: expect.any(String),
                email: "alice@tdb.local",
                fonction: "Directrice",
                nom: "Boucher",
                prenom: "Alice",
                telephone: "0102030405",
              },
              {
                _id: expect.any(String),
                created_at: expect.any(String),
                email: "corinne@tdb.local",
                fonction: "Service administratif",
                nom: "Jean",
                prenom: "Corinne",
                telephone: "0102030406",
              },

              // cas spécial quand on a créé l'utilisateur de test dans l'organisation cible
              ...(organisationLabel === "OF cible"
                ? [
                    {
                      _id: expect.any(String),
                      created_at: expect.any(String),
                      email: "OFA UAI : 0000000A - SIRET : 00000000000018@tdb.local",
                      fonction: "Responsable administratif",
                      nom: "Dupont",
                      prenom: "Jean",
                      telephone: "",
                    },
                  ]
                : []),
            ]);
          } else {
            expectForbiddenError(response);
          }
        }
      );
    });
  });

  describe("GET /organismes/:id/indicateurs/effectifs - indicateurs effectifs d'un organisme", () => {
    const ANNEE_SCOLAIRE = "2022-2023";
    const date = "2023-04-13T10:00:00.000Z";

    it("Erreur si non authentifié", async () => {
      const response = await httpClient.get(`/api/v1/organisme/${id(1)}/indicateurs/effectifs?date=${date}`);

      expectUnauthorizedError(response);
    });

    describe("Permissions", () => {
      beforeEach(async () => {
        effectifsDb().insertMany([
          // 5 apprentis
          ...(await generate(5, async () => {
            const effectif = {
              _id: new ObjectId(),
              ...(await createSampleEffectif({
                ...(await commonEffectifsAttributes()),
                formation: createRandomFormation(ANNEE_SCOLAIRE, new Date(date)),
                annee_scolaire: ANNEE_SCOLAIRE,
                contrats: [
                  {
                    date_debut: new Date(date),
                  },
                ],
              })),
            };

            const effectifGenerated = {
              ...effectif,
              _computed: {
                ...effectif._computed,
                statut: createComputedStatutObject(effectif, new Date(date)),
              },
            };

            return effectifGenerated;
          })),

          // 10 Inscrit
          ...(await generate(10, async () => {
            const moinsDe90Jours = new Date(new Date(date).getTime());
            moinsDe90Jours.setDate(moinsDe90Jours.getDate() + 89);

            return {
              _id: new ObjectId(),
              ...(await createSampleEffectif({
                ...(await commonEffectifsAttributes()),
                formation: createRandomFormation(ANNEE_SCOLAIRE, new Date(date)),
                annee_scolaire: ANNEE_SCOLAIRE,
              })),
            };
          })),

          // // 15 ApprentiToAbandon
          ...(await generate(15, async () => {
            const plusDe180Jours = new Date(new Date(date).getTime());
            plusDe180Jours.setDate(plusDe180Jours.getDate() - 191);

            const effectif = {
              _id: new ObjectId(),
              ...(await createSampleEffectif({
                ...(await commonEffectifsAttributes()),
                formation: createRandomFormation(ANNEE_SCOLAIRE, plusDe180Jours),
                annee_scolaire: ANNEE_SCOLAIRE,
                contrats: [
                  {
                    date_debut: plusDe180Jours,
                    date_fin: plusDe180Jours,
                    date_rupture: plusDe180Jours,
                  },
                ],
              })),
            };

            const effectifGenerated = {
              ...effectif,
              _computed: {
                ...effectif._computed,
                statut: createComputedStatutObject(effectif, new Date(date)),
              },
            };

            return effectifGenerated;
          })),

          // 20 ApprentiToInscrit
          ...(await generate(20, async () => {
            const effectif = {
              _id: new ObjectId(),
              ...(await createSampleEffectif({
                ...(await commonEffectifsAttributes()),
                formation: createRandomFormation(ANNEE_SCOLAIRE, new Date(date)),
                annee_scolaire: ANNEE_SCOLAIRE,
                contrats: [
                  {
                    date_debut: addDays(new Date(date), -100),
                    date_fin: addDays(new Date(date), 50),
                    date_rupture: new Date(date),
                  },
                ],
              })),
            };

            const effectifGenerated = {
              ...effectif,
              _computed: {
                ...effectif._computed,
                statut: createComputedStatutObject(effectif, new Date(date)),
              },
            };

            return effectifGenerated;
          })),
        ]);
      });

      // "Tête de réseau Responsable" is difficult to test using current test case fixtures & structure
      testPermissions<boolean, "Tête de réseau Responsable">(
        {
          "OF cible": true,
          "OF responsable": true,
          "OF formateur": false,
          "OF non lié": false,
          "Tête de réseau même réseau": true,
          // "Tête de réseau Responsable": true,
          "Tête de réseau autre réseau": false,
          "DREETS même région": true,
          "DREETS autre région": false,
          "Conseil Régional même région": false,
          "Conseil Régional autre région": false,
          "DDETS même département": true,
          "DDETS autre département": false,
          "Académie même académie": true,
          "Académie autre académie": false,
          "Opérateur public national": false,
          Administrateur: true,
        },
        async (organisation, allowed) => {
          const response = await requestAsOrganisation(
            organisation,
            "get",
            `/api/v1/organismes/${id(1)}/indicateurs/effectifs?date=${date}`
          );

          if (allowed) {
            expect(response.status).toStrictEqual(200);
            expect(response.data).toStrictEqual({
              apprenants: 35,
              apprentis: 5,
              inscrits: 10,
              abandons: 15,
              rupturants: 20,
            });
          } else {
            expectForbiddenError(response);
          }
        }
      );
    });
  });

  describe("POST /organismes/get-by-uai-siret - route publique d'inscription", () => {
    const { uai, siret } = organismesByLabel["OF cible"];

    beforeEach(async () => {
      await organismesDb().updateOne(
        { _id: organismesByLabel["OF cible"]._id },
        {
          $set: {
            api_key_hash: "empreinte-de-la-cle",
            api_key_last4: "1234",
            api_uai: "0000000A",
            api_siret: "00000000000018",
            api_configuration_date: new Date(),
            mode_de_transmission: "API",
          },
        }
      );
    });

    it("ne divulgue aucun champ sensible (clé API, mode_de_transmission…) à un appelant anonyme", async () => {
      const response = await httpClient.post("/api/v1/organismes/get-by-uai-siret", { uai, siret });

      expect(response.status).toStrictEqual(200);
      expect(response.data).toMatchObject({ siret, uai });
      // Aucun secret ne doit fuiter
      expect(response.data).not.toHaveProperty("api_key_hash");
      expect(response.data).not.toHaveProperty("api_key_last4");
      expect(response.data).not.toHaveProperty("api_uai");
      expect(response.data).not.toHaveProperty("api_siret");
      expect(response.data).not.toHaveProperty("api_configuration_date");
      expect(response.data).not.toHaveProperty("mode_de_transmission");
    });
  });

  describe("POST /organismes/:id/api-key et /verify-user - clé d'échange ERP", () => {
    const ofCible = profilsPermissionByLabel["OF cible"];
    const { uai, siret } = organismesByLabel["OF cible"];
    const genererCle = async () => {
      const response = await requestAsOrganisation(ofCible, "post", `/api/v1/organismes/${organismeCibleId}/api-key`);
      expect(response.status).toStrictEqual(200);
      return response.data.apiKey as string;
    };

    it("ne renvoie la clé qu'à sa génération, puis seulement ses 4 derniers caractères", async () => {
      const apiKey = await genererCle();

      const stocke = await organismesDb().findOne({ _id: organismesByLabel["OF cible"]._id });
      expect(stocke).toMatchObject({ api_key_hash: hashApiKey(apiKey), api_key_last4: apiKey.slice(-4) });
      expect(JSON.stringify(stocke)).not.toContain(apiKey);

      const detail = await requestAsOrganisation(ofCible, "get", `/api/v1/organismes/${organismeCibleId}`);
      expect(detail.data.api_key_last4).toStrictEqual(apiKey.slice(-4));
      expect(detail.data).not.toHaveProperty("api_key_hash");
      expect(JSON.stringify(detail.data)).not.toContain(apiKey);
    });

    it("compare la clé renvoyée par l'ERP à l'empreinte stockée", async () => {
      const apiKey = await genererCle();
      const verifier = (api_key: string) =>
        requestAsOrganisation(ofCible, "post", `/api/v1/organismes/${organismeCibleId}/verify-user`, {
          siret,
          uai,
          erp: "ymag",
          api_key,
        });

      expectForbiddenError(await verifier(randomUUID()));
      expectForbiddenError(await verifier(hashApiKey(apiKey)));
      expect((await verifier(apiKey)).status).toStrictEqual(200);
    });
  });

  describe("PUT /organismes/:id/configure-erp - configuration du mode de transmission d'un organisme", () => {
    it("Erreur si non authentifié", async () => {
      const response = await httpClient.put(`/api/v1/organismes/${id(1)}/configure-erp`, {
        mode_de_transmission: "MANUEL",
      });

      expectUnauthorizedError(response);
    });

    describe("Permissions", () => {
      testPermissions(
        {
          "OF cible": true,
          "OF non lié": false,
          "OF formateur": false,
          "OF responsable": false,
          "Tête de réseau même réseau": false,
          "Tête de réseau Responsable": false,
          "Tête de réseau autre réseau": false,
          "DREETS même région": false,
          "DREETS autre région": false,
          "Conseil Régional même région": false,
          "Conseil Régional autre région": false,
          "DDETS même département": false,
          "DDETS autre département": false,
          "Académie même académie": false,
          "Académie autre académie": false,
          "Opérateur public national": false,
          Administrateur: true,
        },
        async (organisation, allowed) => {
          const response = await requestAsOrganisation(
            organisation,
            "put",
            `/api/v1/organismes/${id(1)}/configure-erp`,
            {
              mode_de_transmission: "MANUEL",
            }
          );

          if (allowed) {
            assert.strictEqual(response.status, 200);
            assert.deepStrictEqual(response.data, {
              message: "success",
            });
          } else {
            expectForbiddenError(response);
          }
        }
      );
    });
  });

  describe("DELETE /organismes/:id/configure-erp - réinitialisation du mode de transmission d'un organisme", () => {
    beforeEach(async () => {
      await organismesDb().updateOne(
        { _id: new ObjectId(organismeCibleId) },
        {
          $set: {
            mode_de_transmission: "API",
            mode_de_transmission_configuration_date: new Date(),
            mode_de_transmission_configuration_author_fullname: "Alex Martin",
            erps: ["ymag"],
            erp_unsupported: "autre",
            api_configuration_date: new Date(),
            api_siret: "00000000000018",
            api_uai: "0000000A",
            api_key_hash: "empreinte-cle-api",
            api_key_last4: "-api",
          },
        }
      );
    });

    it("Erreur si non authentifié", async () => {
      const response = await httpClient.delete(`/api/v1/organismes/${organismeCibleId}/configure-erp`);

      expectUnauthorizedError(response);
    });

    it("Interdit à un OF non lié", async () => {
      const response = await requestAsOrganisation(
        profilsPermissionByLabel["OF non lié"],
        "delete",
        `/api/v1/organismes/${organismeCibleId}/configure-erp`
      );

      expectForbiddenError(response);
    });

    it("Retire la configuration de transmission et garde la clé d'API", async () => {
      const response = await requestAsOrganisation(
        profilsPermissionByLabel["OF cible"],
        "delete",
        `/api/v1/organismes/${organismeCibleId}/configure-erp`
      );

      expect(response.status).toBe(200);
      const organisme = await organismesDb().findOne({ _id: new ObjectId(organismeCibleId) });
      expect(organisme?.erps).toStrictEqual([]);
      expect(organisme?.api_key_hash).toBe("empreinte-cle-api");
      expect(organisme?.api_key_last4).toBe("-api");
      for (const champ of [
        "mode_de_transmission",
        "mode_de_transmission_configuration_date",
        "mode_de_transmission_configuration_author_fullname",
        "erp_unsupported",
        "api_configuration_date",
        "api_siret",
        "api_uai",
      ]) {
        expect(organisme, champ).not.toHaveProperty(champ);
      }
    });
  });
});
