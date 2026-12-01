import { strict as assert } from "assert";

import * as Boom from "@hapi/boom";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { ObjectId } from "mongodb";
import { it, describe } from "vitest";

import { createSipaVnextUser, deleteSipaVnextUser, loginSipaVnext } from "@/common/actions/sipa-vnext-comptes.actions";
import { sipaUsersDb, sipaVnextUsersDb } from "@/common/model/collections";
import { compare, hash } from "@/common/utils/passwordUtils";
import config from "@/config";
import { useMongo } from "@tests/jest/setupMongo";

const MOT_DE_PASSE = "sipa-vnext-mot-de-passe";
const statusOf = (err: unknown) => (err as Boom.Boom).output.statusCode;

describe("Comptes SIPA vnext", () => {
  useMongo();

  it("crée un compte avec un mot de passe hashé, dans sipaVnextUsers seulement", async () => {
    await createSipaVnextUser("omogen-vnext", { password: MOT_DE_PASSE });

    const compte = await sipaVnextUsersDb().findOne({ username: "omogen-vnext" });
    assert.ok(compte);
    assert.notStrictEqual(compte.password, MOT_DE_PASSE);
    assert.ok(compare(MOT_DE_PASSE, compte.password));
    assert.strictEqual(await sipaUsersDb().countDocuments({}), 0);
  });

  it("reprend un hash existant tel quel, et le mot de passe d'origine permet de se connecter", async () => {
    const hashRecette = hash(MOT_DE_PASSE);

    await createSipaVnextUser("omogen-affelnet-sipa", { passwordHash: hashRecette });
    const { token } = await loginSipaVnext("omogen-affelnet-sipa", MOT_DE_PASSE);

    const compte = await sipaVnextUsersDb().findOne({ username: "omogen-affelnet-sipa" });
    assert.strictEqual(compte?.password, hashRecette);
    assert.ok(token);
  });

  it("refuse un hash qui n'est pas du sha512crypt", async () => {
    for (const passwordHash of ["", "pas-un-hash", "$2b$10$abcdefghijklmnopqrstuv", hash(MOT_DE_PASSE).slice(0, -1)]) {
      await assert.rejects(createSipaVnextUser("omogen-vnext", { passwordHash }), (err) => statusOf(err) === 400);
    }
    assert.strictEqual(await sipaVnextUsersDb().countDocuments({}), 0);
  });

  it("refuse un identifiant hors format, un doublon et un mot de passe hors bornes", async () => {
    await assert.rejects(
      createSipaVnextUser("omogen vnext", { password: MOT_DE_PASSE }),
      (err) => statusOf(err) === 400
    );
    await assert.rejects(createSipaVnextUser("omogen-vnext", { password: "court" }), (err) => statusOf(err) === 400);

    await createSipaVnextUser("omogen-vnext", { password: MOT_DE_PASSE });
    await assert.rejects(
      createSipaVnextUser("omogen-vnext", { password: MOT_DE_PASSE }),
      (err) => statusOf(err) === 409
    );
  });

  it("le login renvoie un jeton de portée sipa-vnext et met à jour last_connection", async () => {
    await createSipaVnextUser("omogen-vnext", { password: MOT_DE_PASSE });

    const { token, expiresIn } = await loginSipaVnext("omogen-vnext", MOT_DE_PASSE);

    const decoded = jwt.verify(token, config.auth.sipa.jwtSecret as string) as JwtPayload;
    assert.strictEqual(decoded.scope, "sipa-vnext");
    assert.strictEqual(decoded.sub, "omogen-vnext");
    assert.strictEqual(expiresIn, config.auth.sipa.expiresIn);
    const compte = await sipaVnextUsersDb().findOne({ username: "omogen-vnext" });
    assert.ok(compte?.last_connection instanceof Date);
  });

  it("le login refuse un mauvais mot de passe et un compte qui n'existe que pour la v2", async () => {
    await createSipaVnextUser("omogen-vnext", { password: MOT_DE_PASSE });
    await sipaUsersDb().insertOne({
      _id: new ObjectId(),
      username: "compte-v2",
      password: hash(MOT_DE_PASSE),
      created_at: new Date(),
    });

    await assert.rejects(loginSipaVnext("omogen-vnext", "mauvais-mot-de-passe"), (err) => statusOf(err) === 401);
    await assert.rejects(loginSipaVnext("compte-v2", MOT_DE_PASSE), (err) => statusOf(err) === 401);
  });

  it("supprime un compte, erreur si introuvable", async () => {
    await createSipaVnextUser("omogen-vnext", { password: MOT_DE_PASSE });

    await deleteSipaVnextUser("omogen-vnext");

    assert.strictEqual(await sipaVnextUsersDb().countDocuments({}), 0);
    await assert.rejects(deleteSipaVnextUser("omogen-vnext"), (err) => statusOf(err) === 404);
  });
});
