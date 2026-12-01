import * as Boom from "@hapi/boom";
import { ObjectId } from "mongodb";
import { SIPA_PASSWORD_MAX_LENGTH, SIPA_PASSWORD_MIN_LENGTH, zSipaUsername } from "shared/models/data/sipaUsers.model";

import { sipaVnextUsersDb } from "@/common/model/collections";
import { createSipaVnextToken } from "@/common/utils/jwtUtils";
import { compareWithTimingSafety, hash } from "@/common/utils/passwordUtils";
import config from "@/config";

const HASH_SHA512CRYPT = /^\$6\$rounds=\d+\$[./0-9A-Za-z]{1,16}\$[./0-9A-Za-z]{86}$/;

export type SecretCompteSipaVnext = { password: string } | { passwordHash: string };

function hashDuSecret(secret: SecretCompteSipaVnext): string {
  if ("passwordHash" in secret) {
    if (!HASH_SHA512CRYPT.test(secret.passwordHash)) {
      throw Boom.badRequest("Hash invalide : sha512crypt attendu ($6$rounds=...$sel$empreinte)");
    }
    return secret.passwordHash;
  }
  if (secret.password.length < SIPA_PASSWORD_MIN_LENGTH || secret.password.length > SIPA_PASSWORD_MAX_LENGTH) {
    throw Boom.badRequest(
      `Le mot de passe doit faire entre ${SIPA_PASSWORD_MIN_LENGTH} et ${SIPA_PASSWORD_MAX_LENGTH} caractères`
    );
  }
  return hash(secret.password);
}

export async function createSipaVnextUser(username: string, secret: SecretCompteSipaVnext): Promise<void> {
  if (!zSipaUsername.safeParse(username).success) {
    throw Boom.badRequest("Username invalide : alphanumérique + . - _ (max 64 caractères)");
  }
  const password = hashDuSecret(secret);
  const existing = await sipaVnextUsersDb().findOne({ username });
  if (existing) throw Boom.conflict(`Le compte SIPA vnext "${username}" existe déjà`);
  await sipaVnextUsersDb().insertOne({ _id: new ObjectId(), username, password, created_at: new Date() });
}

export async function deleteSipaVnextUser(username: string): Promise<void> {
  const { deletedCount } = await sipaVnextUsersDb().deleteOne({ username });
  if (!deletedCount) throw Boom.notFound(`Compte SIPA vnext "${username}" introuvable`);
}

export async function loginSipaVnext(
  username: string,
  password: string
): Promise<{ token: string; expiresIn: number }> {
  const user = config.auth.sipa.jwtSecret ? await sipaVnextUsersDb().findOne({ username: { $eq: username } }) : null;
  const passOk = compareWithTimingSafety(password, user?.password);
  if (!user || !passOk) throw Boom.unauthorized("Identifiant ou mot de passe incorrect");
  await sipaVnextUsersDb().updateOne({ _id: user._id }, { $set: { last_connection: new Date() } });

  return { token: createSipaVnextToken(username), expiresIn: config.auth.sipa.expiresIn };
}
