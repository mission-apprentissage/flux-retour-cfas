import { ObjectId } from "mongodb";
import { IOrganisation } from "shared/models/data/organisations.model";
import { describe, expect, it, beforeEach } from "vitest";

import { getAcl } from "@/common/actions/helpers/permissions-organisme";
import { organismesDb, reseauxDb } from "@/common/model/collections";
import { useMongo } from "@tests/jest/setupMongo";
import { organismes, organismesByLabel, profilsPermissionByLabel, reseaux } from "@tests/utils/permissions";
import { id } from "@tests/utils/testUtils";

const created_at = new Date("2023-04-12T18:00:00.000Z");

const aucunAcces = {
  viewContacts: false,
  infoTransmissionEffectifs: false,
  indicateursEffectifs: false,
  effectifsNominatifs: {
    apprenant: false,
    apprenti: false,
    inscritSansContrat: false,
    rupturant: false,
    abandon: false,
    inconnu: false,
  },
  manageEffectifs: false,
  configurerModeTransmission: false,
};

describe("getAcl()", () => {
  useMongo();
  beforeEach(async () => {
    await organismesDb().insertMany(organismes);
    await reseauxDb().insertMany(reseaux);
  });

  it.each<IOrganisation>([
    {
      _id: new ObjectId(id(30)),
      type: "FRANCE_TRAVAIL",
      nom: "France Travail Bretagne",
      code_region: "53",
      created_at,
    },
    { _id: new ObjectId(id(31)), type: "MISSION_LOCALE", nom: "ML Rennes", ml_id: 1, created_at },
    { _id: new ObjectId(id(32)), type: "ARML", nom: "ARML Bretagne", region_list: ["53"], created_at },
    { _id: new ObjectId(id(33)), type: "CARIF_OREF_NATIONAL", created_at },
    { _id: new ObjectId(id(34)), type: "CARIF_OREF_REGIONAL", code_region: "53", created_at },
    profilsPermissionByLabel["Opérateur public national"],
    { _id: new ObjectId(id(35)), type: "DRAAF", code_region: "53", created_at },
    { _id: new ObjectId(id(36)), type: "DRAFPIC", code_region: "53", created_at },
    profilsPermissionByLabel["Conseil Régional même région"],
  ])("ne donne aucun accès au type $type", async (organisation) => {
    expect(await getAcl(organisation)).toStrictEqual(aucunAcces);
  });

  it("donne tous les accès à un administrateur", async () => {
    expect(await getAcl(profilsPermissionByLabel["Administrateur"])).toStrictEqual({
      viewContacts: true,
      infoTransmissionEffectifs: true,
      indicateursEffectifs: true,
      effectifsNominatifs: {
        apprenant: true,
        apprenti: true,
        inscritSansContrat: true,
        rupturant: true,
        abandon: true,
        inconnu: true,
      },
      manageEffectifs: true,
      configurerModeTransmission: true,
    });
  });

  it("limite un organisme de formation à lui-même et à ses formateurs, sans les formateurs à responsabilité partielle pour les effectifs", async () => {
    const organisme = organismesByLabel["OF non lié"];
    const formateurComplet = new ObjectId(id(40));
    const formateurPartiel = new ObjectId(id(41));
    await organismesDb().updateOne(
      { _id: organisme._id },
      {
        $set: {
          organismesFormateurs: [
            { _id: formateurComplet, siret: "00000000000042", responsabilitePartielle: false },
            { _id: formateurPartiel, siret: "00000000000059", responsabilitePartielle: true },
          ],
        },
      }
    );

    const tousLiens = {
      id: { $in: [organisme._id.toString(), formateurComplet.toString(), formateurPartiel.toString()] },
    };
    const accesComplet = { id: { $in: [organisme._id.toString(), formateurComplet.toString()] } };

    expect(await getAcl(profilsPermissionByLabel["OF non lié"])).toStrictEqual({
      viewContacts: tousLiens,
      infoTransmissionEffectifs: tousLiens,
      indicateursEffectifs: tousLiens,
      effectifsNominatifs: {
        apprenant: accesComplet,
        apprenti: accesComplet,
        inscritSansContrat: accesComplet,
        rupturant: accesComplet,
        abandon: accesComplet,
        inconnu: accesComplet,
      },
      manageEffectifs: accesComplet,
      configurerModeTransmission: { id: { $in: [organisme._id.toString()] } },
    });
  });

  it("refuse un organisme de formation dont l'organisme est introuvable", async () => {
    await expect(
      getAcl({ _id: new ObjectId(id(42)), type: "ORGANISME_FORMATION", uai: null, siret: "99999999900013", created_at })
    ).rejects.toThrow("organisme de l'organisation non trouvé");
  });

  it("limite une tête de réseau non responsable aux indicateurs de son réseau", async () => {
    const sameReseau = { reseau: { $in: ["CCI"] } };
    expect(await getAcl(profilsPermissionByLabel["Tête de réseau même réseau"])).toStrictEqual({
      viewContacts: sameReseau,
      infoTransmissionEffectifs: sameReseau,
      indicateursEffectifs: sameReseau,
      effectifsNominatifs: {
        apprenant: false,
        apprenti: false,
        inscritSansContrat: false,
        rupturant: false,
        abandon: false,
        inconnu: false,
      },
      manageEffectifs: false,
      configurerModeTransmission: false,
    });
  });

  it("donne à une tête de réseau responsable les effectifs de son réseau", async () => {
    const sameReseau = { reseau: { $in: ["COMP_DU_DEVOIR"] } };
    expect(await getAcl(profilsPermissionByLabel["Tête de réseau Responsable"])).toStrictEqual({
      viewContacts: sameReseau,
      infoTransmissionEffectifs: sameReseau,
      indicateursEffectifs: sameReseau,
      effectifsNominatifs: {
        apprenant: sameReseau,
        apprenti: sameReseau,
        inscritSansContrat: sameReseau,
        rupturant: sameReseau,
        abandon: sameReseau,
        inconnu: sameReseau,
      },
      manageEffectifs: sameReseau,
      configurerModeTransmission: false,
    });
  });

  it("refuse une tête de réseau dont le réseau est introuvable", async () => {
    await expect(
      getAcl({ _id: new ObjectId(id(43)), type: "TETE_DE_RESEAU", reseau: "INCONNU", created_at })
    ).rejects.toThrow("reseau de l'organisation non trouvé");
  });

  it.each<[IOrganisation, Record<string, { $in: string[] }>]>([
    [profilsPermissionByLabel["DREETS même région"], { region: { $in: ["53"] } }],
    [profilsPermissionByLabel["DDETS même département"], { departement: { $in: ["56"] } }],
    [profilsPermissionByLabel["Académie même académie"], { academie: { $in: ["14"] } }],
  ])("limite le type $0.type à son territoire", async (organisation, territoire) => {
    expect(await getAcl(organisation)).toStrictEqual({
      viewContacts: territoire,
      infoTransmissionEffectifs: true,
      indicateursEffectifs: territoire,
      effectifsNominatifs: {
        apprenant: false,
        apprenti: false,
        inscritSansContrat: territoire,
        rupturant: territoire,
        abandon: territoire,
        inconnu: false,
      },
      manageEffectifs: false,
      configurerModeTransmission: false,
    });
  });
});
