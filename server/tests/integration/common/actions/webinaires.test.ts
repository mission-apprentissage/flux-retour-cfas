import { ObjectId } from "bson";
import type { IOrganisation } from "shared/models/data/organisations.model";
import type { IUsersMigration } from "shared/models/data/usersMigration.model";
import type { IWebinaire } from "shared/models/data/webinaires.model";
import { describe, expect, it } from "vitest";

import { countWebinairesAVenir, listWebinairesAVenirParCfa } from "@/common/actions/webinaires/webinaires.actions";
import { organisationsDb, usersMigrationDb, webinairesDb } from "@/common/model/collections";
import { useMongo } from "@tests/jest/setupMongo";
import { testDoc } from "@tests/utils/testUtils";

useMongo();

const JOUR = 24 * 60 * 60 * 1000;
const dans = (jours: number) => new Date(Date.now() + jours * JOUR);

async function insererOrganisateur(
  utilisateur: Partial<IUsersMigration>,
  organisation: Record<string, unknown> = { type: "DDETS", code_departement: "33" }
) {
  const organisationId = new ObjectId();
  await organisationsDb().insertOne({ _id: organisationId, ...organisation } as unknown as IOrganisation, {
    bypassDocumentValidation: true,
  });
  const userId = new ObjectId();
  await usersMigrationDb().insertOne(
    testDoc<IUsersMigration>({ _id: userId, organisation_id: organisationId, ...utilisateur }),
    { bypassDocumentValidation: true }
  );
  return { organisationId, userId };
}

async function insererWebinaire(overrides: Partial<IWebinaire> & Pick<IWebinaire, "organisateur">) {
  const webinaire: IWebinaire = {
    _id: new ObjectId(),
    titre: "Webinaire de test",
    modele: "sans_modele",
    date_debut: dans(7),
    date_fin: dans(7.05),
    lien_visio: "https://visio.example.fr/salle",
    territoire: { region: "75", departement: "33" },
    cfa_invites: [],
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
  await webinairesDb().insertOne(webinaire, { bypassDocumentValidation: true });
  return webinaire;
}

const invite = (organismeId: ObjectId) => ({ organisme_id: organismeId, invite_at: new Date() });

describe("listWebinairesAVenirParCfa", () => {
  it("ne renvoie rien sans CFA ni webinaire", async () => {
    expect((await listWebinairesAVenirParCfa([])).size).toBe(0);
    expect((await listWebinairesAVenirParCfa([new ObjectId()])).size).toBe(0);
  });

  it("donne à chaque CFA invité ses webinaires à venir, avec l'organisateur et son organisation", async () => {
    const cfaInvite = new ObjectId();
    const cfaAutre = new ObjectId();
    const organisateur = await insererOrganisateur({ prenom: "alexandra", nom: "Durand" });
    const webinaire = await insererWebinaire({
      date_debut: dans(5),
      organisateur: { user_id: organisateur.userId, organisation_id: organisateur.organisationId },
      cfa_invites: [invite(cfaInvite)],
    });

    const parCfa = await listWebinairesAVenirParCfa([cfaInvite, cfaAutre]);

    expect(parCfa.get(cfaInvite.toString())).toEqual([
      {
        id: webinaire._id.toString(),
        date_debut: webinaire.date_debut,
        organisateur: "Alexandra.D",
        organisation: expect.stringMatching(/^DDETS /),
      },
    ]);
    expect(parCfa.has(cfaAutre.toString())).toBe(false);
  });

  it("ignore les webinaires passés et ceux d'un autre CFA, et trie du plus proche au plus lointain", async () => {
    const cfa = new ObjectId();
    const organisateur = await insererOrganisateur({ prenom: "Léa", nom: "martin" });
    const ref = { user_id: organisateur.userId, organisation_id: organisateur.organisationId };
    const lointain = await insererWebinaire({ date_debut: dans(30), organisateur: ref, cfa_invites: [invite(cfa)] });
    await insererWebinaire({ date_debut: dans(-2), organisateur: ref, cfa_invites: [invite(cfa)] });
    const proche = await insererWebinaire({ date_debut: dans(3), organisateur: ref, cfa_invites: [invite(cfa)] });
    await insererWebinaire({ date_debut: dans(4), organisateur: ref, cfa_invites: [invite(new ObjectId())] });

    const webinaires = (await listWebinairesAVenirParCfa([cfa])).get(cfa.toString());

    expect(webinaires?.map((webinaire) => webinaire.id)).toEqual([proche._id.toString(), lointain._id.toString()]);
    expect(webinaires?.[0].organisateur).toBe("Léa.M");
  });

  it("garde un libellé neutre quand l'organisateur ou son organisation n'existent plus", async () => {
    const cfa = new ObjectId();
    await insererWebinaire({
      organisateur: { user_id: new ObjectId(), organisation_id: new ObjectId() },
      cfa_invites: [invite(cfa)],
    });

    expect((await listWebinairesAVenirParCfa([cfa])).get(cfa.toString())?.[0]).toMatchObject({
      organisateur: "Un agent",
      organisation: "Organisation inconnue",
    });
  });
});

describe("countWebinairesAVenir", () => {
  it("compte les webinaires à venir du territoire : département quand il est désigné, sinon région, sinon tous", async () => {
    const organisateur = await insererOrganisateur({});
    const ref = { user_id: organisateur.userId, organisation_id: organisateur.organisationId };
    await insererWebinaire({ organisateur: ref, territoire: { region: "75", departement: "33" } });
    await insererWebinaire({ organisateur: ref, territoire: { region: "75" } });
    await insererWebinaire({ organisateur: ref, territoire: { region: "84", departement: "69" } });
    await insererWebinaire({
      organisateur: ref,
      date_debut: dans(-1),
      territoire: { region: "75", departement: "33" },
    });

    expect(await countWebinairesAVenir()).toBe(3);
    expect(await countWebinairesAVenir({ regions: ["75"] })).toBe(2);
    expect(await countWebinairesAVenir({ regions: ["75"], departements: ["33"] })).toBe(1);
    expect(await countWebinairesAVenir({ regions: ["11"] })).toBe(0);
  });
});
