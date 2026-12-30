import * as Boom from "@hapi/boom";
import { Document, ObjectId, WithId } from "mongodb";
import { organisationAvecAdministrateurs } from "shared";
import { getOrganisationLabel } from "shared/models/data/organisations.model";
import { IUsersMigration } from "shared/models/data/usersMigration.model";
import { escapeRegex } from "shared/utils";

import { organisationsDb, usersMigrationDb } from "@/common/model/collections";
import { AuthContext } from "@/common/model/internal/AuthContext";
import { sendEmail } from "@/common/services/mailer/mailer";
import { createActivationToken } from "@/common/utils/jwtUtils";
import { hash, compareWithTimingSafety, isTooWeak } from "@/common/utils/passwordUtils";
import { getCurrentTime } from "@/common/utils/timeUtils";
import config from "@/config";

interface UserRegistration {
  email: string;
  nom: string;
  prenom: string;
  civility?: "Madame" | "Monsieur";
  fonction: string;
  telephone: string;
  password: string;
  has_accept_cgu_version: string;
}

export const createUser = async (user: UserRegistration, organisationId: ObjectId): Promise<ObjectId> => {
  const insertedId = new ObjectId();
  await usersMigrationDb().insertOne({
    _id: insertedId,
    account_status: "PENDING_EMAIL_VALIDATION",
    password_updated_at: getCurrentTime(),
    connection_history: [],
    emails: [],
    created_at: getCurrentTime(),
    ...user,
    password: hash(user.password),
    organisation_id: organisationId,
  });

  return insertedId;
};

const updateUserPassword = async (userId: ObjectId, password: string) => {
  await usersMigrationDb().findOneAndUpdate(
    { _id: userId },
    {
      $set: {
        password: hash(password),
      },
    }
  );
};

export const authenticate = async (email: string, password: string) => {
  const user = await usersMigrationDb().findOne({ email });
  const passOk = compareWithTimingSafety(password, user?.password);
  if (!user || !passOk) {
    return null;
  }
  if (isTooWeak(user.password)) {
    await updateUserPassword(user._id, password);
  }
  return user;
};

export const getUserByEmail = async (email: string) => {
  const user = await usersMigrationDb().findOne(
    { email },
    {
      projection: {
        emails: 0,
        connection_history: 0,
        password: 0,
      },
    }
  );
  return user;
};

const emailSansCasse = (email: string) => ({ $regex: `^${escapeRegex(email)}$`, $options: "i" });

/**
 * Un compte existe-t-il déjà pour cet email ? Comparaison insensible à la casse, comme le contrôle
 * qui refuse l'inscription (`registerCfa`) : les deux doivent rester alignés, sans quoi on enverrait
 * des liens d'inscription que le parcours rejettera.
 */
export const isEmailAlreadyUsed = async (email: string): Promise<boolean> => {
  const user = await usersMigrationDb().findOne({ email: emailSansCasse(email) }, { projection: { _id: 1 } });
  return Boolean(user);
};

export const getUserByEmailIgnoringCase = (email: string) =>
  usersMigrationDb().findOne({ email: emailSansCasse(email) });

export const getDetailedUserById = async (_id: string | ObjectId) => {
  const user = await usersMigrationDb()
    .aggregate([
      { $match: { _id: new ObjectId(_id) } },
      {
        $lookup: {
          from: "organisations",
          localField: "organisation_id",
          foreignField: "_id",
          as: "organisation",
          pipeline: [
            {
              $lookup: {
                from: "organismes",
                as: "organisme",
                let: {
                  uai: "$uai",
                  siret: "$siret",
                },
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [{ $eq: ["$siret", "$$siret"] }, { $eq: ["$uai", "$$uai"] }],
                      },
                    },
                  },
                ],
              },
            },
            { $unwind: { path: "$organisme", preserveNullAndEmptyArrays: true } },

            // lookup other email domains (used to compare user email domain with organisation domain)
            {
              $lookup: {
                from: usersMigrationDb().collectionName,
                localField: "_id",
                foreignField: "organisation_id",
                as: "domains",
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $eq: ["$account_status", "CONFIRMED"],
                      },
                    },
                  },
                  { $project: { splittedEmail: { $split: ["$email", "@"] } } },
                  { $addFields: { domain: { $last: "$splittedEmail" } } },
                  { $group: { _id: null, domains: { $addToSet: "$domain" } } },
                ],
              },
            },
          ],
        },
      },
      { $unwind: { path: "$organisation", preserveNullAndEmptyArrays: true } },

      { $project: { password: 0, emails: 0, organisation_id: 0 } },
    ])
    .next();
  if (user?.organisation?.domains?.[0]?.domains) {
    user.organisation.domains = user.organisation.domains[0].domains;
  }

  if (user?.organisation) {
    user.organisation.label = getOrganisationLabel(user.organisation);
  }

  return user;
};

async function findMatchingOrganisationIds(searchTerm: string): Promise<ObjectId[]> {
  const escapedTerm = escapeRegex(searchTerm.trim());

  const matchingOrganisations = await organisationsDb()
    .aggregate([
      {
        $lookup: {
          from: "organismes",
          let: { siret: "$siret", uai: "$uai" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [{ $eq: ["$siret", "$$siret"] }, { $eq: ["$uai", "$$uai"] }],
                },
              },
            },
          ],
          as: "organisme",
        },
      },
      { $unwind: { path: "$organisme", preserveNullAndEmptyArrays: true } },
      {
        $match: {
          $or: [
            { nom: { $regex: escapedTerm, $options: "i" } },
            { siret: { $regex: escapedTerm, $options: "i" } },
            { uai: { $regex: escapedTerm, $options: "i" } },
            { "organisme.nom": { $regex: escapedTerm, $options: "i" } },
            { "organisme.raison_sociale": { $regex: escapedTerm, $options: "i" } },
            { "organisme.enseigne": { $regex: escapedTerm, $options: "i" } },
            { "organisme.siret": { $regex: escapedTerm, $options: "i" } },
            { "organisme.uai": { $regex: escapedTerm, $options: "i" } },
          ],
        },
      },
      { $project: { _id: 1 } },
    ])
    .toArray();

  return matchingOrganisations.map((o) => o._id);
}

function buildUsersAggregationPipeline(
  userQuery: Document,
  organizationFilters: Document,
  sort: { [key: string]: number },
  searchMode: "user" | "org" | "email-exact" | "phone" | "email-domain" | "standard" = "standard"
) {
  const pipeline: Document[] = [];

  const hasTextSearch = userQuery._hasTextSearch;
  const searchTerm = userQuery._searchTerm;

  const cleanQuery = { ...userQuery };
  delete cleanQuery._hasTextSearch;
  delete cleanQuery._searchTerm;
  delete cleanQuery._preFilteredOrgIds;

  if (searchMode === "email-exact" && hasTextSearch && searchTerm) {
    const trimmedTerm = searchTerm.trim().toLowerCase();
    cleanQuery.email = { $regex: `^${escapeRegex(trimmedTerm)}$`, $options: "i" };
  } else if (searchMode === "email-domain" && hasTextSearch && searchTerm) {
    const domain = searchTerm.trim();
    const escapedDomain = escapeRegex(domain);
    cleanQuery.email = { $regex: `^[^@]+${escapedDomain}`, $options: "i" };
  } else if (searchMode === "phone" && hasTextSearch && searchTerm) {
    const normalizedPhone = searchTerm.replace(/[\s.\-+()]/g, "");
    const escapedPhone = escapeRegex(normalizedPhone);
    cleanQuery.telephone = { $regex: escapedPhone, $options: "i" };
  } else if (searchMode === "user" && hasTextSearch && searchTerm) {
    const trimmedTerm = searchTerm.trim();
    if (trimmedTerm.length >= 2 && trimmedTerm.length <= 100) {
      pipeline.push({ $match: { $text: { $search: trimmedTerm } } });
    }
  }

  if (Object.keys(cleanQuery).length > 0) {
    pipeline.push({ $match: cleanQuery });
  }

  pipeline.push(
    {
      $project: {
        _id: 1,
        email: 1,
        nom: 1,
        prenom: 1,
        civility: 1,
        fonction: 1,
        telephone: 1,
        account_status: 1,
        organisation_id: 1,
        created_at: 1,
        has_accept_cgu_version: 1,
        password_updated_at: 1,
        last_connection: 1,
      },
    },
    {
      $lookup: {
        from: "organisations",
        localField: "organisation_id",
        foreignField: "_id",
        as: "organisation",
        pipeline: [
          {
            $lookup: {
              from: "organismes",
              as: "organisme",
              let: {
                uai: "$uai",
                siret: "$siret",
              },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [{ $eq: ["$siret", "$$siret"] }, { $eq: ["$uai", "$$uai"] }],
                    },
                  },
                },
                {
                  $project: {
                    type: 1,
                    nom: 1,
                    raison_sociale: 1,
                    enseigne: 1,
                    reseaux: 1,
                    nature: 1,
                    siret: 1,
                    uai: 1,
                    "adresse.departement": 1,
                    "adresse.region": 1,
                  },
                },
              ],
            },
          },
          { $unwind: { path: "$organisme", preserveNullAndEmptyArrays: true } },
        ],
      },
    },
    { $unwind: { path: "$organisation", preserveNullAndEmptyArrays: true } },
    {
      $addFields: {
        nomComplet: { $concat: ["$prenom", " ", "$nom"] },
        nomCompletInverse: { $concat: ["$nom", " ", "$prenom"] },
      },
    }
  );

  const postLookupFilters: Document[] = [];

  if (hasTextSearch && searchTerm && searchMode === "standard") {
    const trimmedTerm = searchTerm.trim();

    if (trimmedTerm.length >= 2 && trimmedTerm.length <= 100) {
      const escapedTerm = escapeRegex(trimmedTerm);

      const searchConditions: Document[] = [
        { nom: { $regex: escapedTerm, $options: "i" } },
        { prenom: { $regex: escapedTerm, $options: "i" } },
        { nomComplet: { $regex: escapedTerm, $options: "i" } },
        { nomCompletInverse: { $regex: escapedTerm, $options: "i" } },
        { email: { $regex: escapedTerm, $options: "i" } },
        { telephone: { $regex: escapedTerm, $options: "i" } },
        { "organisation.nom": { $regex: escapedTerm, $options: "i" } },
        { "organisation.siret": { $regex: escapedTerm, $options: "i" } },
        { "organisation.uai": { $regex: escapedTerm, $options: "i" } },
        { "organisation.organisme.nom": { $regex: escapedTerm, $options: "i" } },
        { "organisation.organisme.raison_sociale": { $regex: escapedTerm, $options: "i" } },
        { "organisation.organisme.enseigne": { $regex: escapedTerm, $options: "i" } },
        { "organisation.organisme.siret": { $regex: escapedTerm, $options: "i" } },
        { "organisation.organisme.uai": { $regex: escapedTerm, $options: "i" } },
      ];

      postLookupFilters.push({ $or: searchConditions });
    }
  }

  if (Object.keys(organizationFilters).length > 0) {
    postLookupFilters.push(organizationFilters);
  }

  if (postLookupFilters.length > 0) {
    if (postLookupFilters.length === 1) {
      pipeline.push({ $match: postLookupFilters[0] });
    } else {
      pipeline.push({ $match: { $and: postLookupFilters } });
    }
  }

  pipeline.push({ $sort: sort });

  return pipeline;
}

export const getAllUsers = async (
  query: Document = {},
  {
    page = 1,
    limit = 10,
    sort = { created_at: -1 } as { [key: string]: number },
    forExport = false,
  }: {
    page?: number;
    limit?: number;
    sort?: { [key: string]: number };
    forExport?: boolean;
  } = {}
) => {
  const MAX_EXPORT_LIMIT = 10000;
  const organizationFilters = query._organizationFilters || {};

  const userQuery = { ...query };
  delete userQuery._organizationFilters;

  let searchMode: "user" | "org" | "email-exact" | "phone" | "email-domain" | "standard" = "standard";
  const hasTextSearch = userQuery._hasTextSearch;
  const searchTerm = userQuery._searchTerm;

  if (hasTextSearch && searchTerm) {
    const { analyzeSearchTerm } = await import("@/common/utils/usersFiltersUtils");
    const searchType = analyzeSearchTerm(searchTerm);

    if (searchType === "email-exact") {
      searchMode = "email-exact";
    } else if (searchType === "email-domain") {
      searchMode = "email-domain";
    } else if (searchType === "phone") {
      searchMode = "phone";
    } else if (searchType === "user") {
      searchMode = "user";
    } else if (searchType === "org") {
      const matchingOrgIds = await findMatchingOrganisationIds(searchTerm);

      if (matchingOrgIds.length === 0) {
        return forExport
          ? []
          : {
              users: [],
              pagination: { total: 0, page, limit, lastPage: 0 },
              globalTotal: await usersMigrationDb().estimatedDocumentCount(),
            };
      }

      userQuery.organisation_id = { $in: matchingOrgIds };
      searchMode = "org";
      delete userQuery._hasTextSearch;
      delete userQuery._searchTerm;
    }
  }

  const pipeline = buildUsersAggregationPipeline(userQuery, organizationFilters, sort, searchMode);

  if (forExport) {
    const users = await usersMigrationDb()
      .aggregate([...pipeline, { $limit: MAX_EXPORT_LIMIT }])
      .toArray();

    users?.forEach((user) => {
      if (user?.organisation) {
        user.organisation.label = getOrganisationLabel(user.organisation);
      }
    });

    return users;
  }

  const globalTotalResult = await usersMigrationDb().estimatedDocumentCount();

  const result = await usersMigrationDb()
    .aggregate([
      ...pipeline,
      {
        $facet: {
          pagination: [{ $count: "total" }, { $addFields: { page, limit } }],
          data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        },
      },
      { $unwind: { path: "$pagination" } },
    ])
    .next();

  result?.data?.forEach((user: Document) => {
    if (user?.organisation) {
      user.organisation.label = getOrganisationLabel(user.organisation);
    }
  });

  if (result?.pagination) {
    result.pagination.lastPage = Math.ceil(result.pagination.total / limit);
    result.pagination.globalTotal = globalTotalResult;
  }

  return result;
};

export const getAllUsersForExport = async (
  query: Document = {},
  { sort = { created_at: -1 } }: { sort?: { [key: string]: number } } = {}
) => {
  return getAllUsers(query, { sort, forExport: true });
};

/**
 * Méthode de suppression d'un user depuis son id
 * @param {string} _idStr
 * @returns
 */
export const removeUser = async (_idStr: string | ObjectId) => {
  const _id = new ObjectId(_idStr);
  const user = await usersMigrationDb().findOne({ _id });

  if (!user) {
    throw Boom.notFound("Unable to find user");
  }

  // Idem rejectMembre : pas de retrait du contact côté Brevo (synchro upsert-only).
  return await usersMigrationDb().deleteOne({ _id });
};

export async function adminUpdateUserRole(userId: string, newRole: "admin" | "member"): Promise<void> {
  const userObjectId = new ObjectId(userId);
  const user = await usersMigrationDb().findOne({ _id: userObjectId });

  if (!user) {
    throw Boom.notFound("Utilisateur non trouvé");
  }

  const organisation = await organisationsDb().findOne({ _id: user.organisation_id });
  if (!organisation || !organisationAvecAdministrateurs(organisation.type)) {
    throw Boom.badRequest("Le changement de rôle n'est pas disponible pour ce type d'organisation");
  }

  if (organisation.type !== "ORGANISME_FORMATION" && user.account_status === "PENDING_EMAIL_VALIDATION") {
    throw Boom.badRequest("Ce compte doit d'abord valider son adresse courriel");
  }

  if (user.organisation_role === newRole) {
    throw Boom.badRequest(`L'utilisateur est déjà ${newRole === "admin" ? "administrateur" : "non-administrateur"}`);
  }

  if (user.organisation_role === "admin" && newRole === "member") {
    const adminCount = await usersMigrationDb().countDocuments({
      organisation_id: user.organisation_id,
      organisation_role: "admin",
      account_status: "CONFIRMED",
    });
    if (adminCount <= 1) {
      throw Boom.badRequest("Impossible de retirer le dernier administrateur de l'organisation");
    }
  }

  await usersMigrationDb().updateOne({ _id: userObjectId }, { $set: { organisation_role: newRole } });
}

/**
 * Méthode de mise à jour d'un user depuis son id
 */
export const updateUser = async (_id: string | ObjectId, data: Partial<IUsersMigration>) => {
  const user = await usersMigrationDb().findOne({ _id: new ObjectId(_id) });

  if (!user) {
    throw Boom.notFound("Unable to find user");
  }

  if (data.email && data.email !== user.email) {
    const existingUser = await getUserByEmail(data.email);
    if (existingUser && existingUser._id.toString() !== user._id.toString()) {
      throw Boom.conflict("Cet email est déjà utilisé.");
    }
  }

  const updated = await usersMigrationDb().findOneAndUpdate(
    { _id: user._id },
    {
      $set: {
        email: user.email,
        ...data,
      },
    },
    { returnDocument: "after" }
  );

  return updated;
};

export const updateUserLastConnection = async (userId: ObjectId) => {
  await usersMigrationDb().findOneAndUpdate(
    { _id: userId },
    {
      $set: {
        last_connection: getCurrentTime(),
      },
      $push: { connection_history: getCurrentTime() },
    }
  );
};

/**
 * Méthode de mise à jour du mot de passe d'un user
 */
export async function changePassword(authContext: AuthContext, password: string) {
  await usersMigrationDb().findOneAndUpdate(
    { _id: authContext._id },
    {
      $set: {
        password: hash(password),
        password_updated_at: getCurrentTime(),
      },
    }
  );
}

export async function updateUserProfile(
  ctx: AuthContext,
  infos: Partial<Pick<IUsersMigration, "civility" | "prenom" | "nom" | "telephone" | "has_accept_cgu_version">>
) {
  await usersMigrationDb().findOneAndUpdate(
    { _id: ctx._id },
    {
      $set: infos,
    }
  );
}

export async function getUserById(userId: ObjectId): Promise<WithId<IUsersMigration>> {
  const user = await usersMigrationDb().findOne({ _id: userId });
  if (!user) {
    throw Boom.notFound(`missing user ${userId}`);
  }
  return user;
}

export const RESEND_CONFIRMATION_EMAIL_COOLDOWN_MS = 60 * 1000;

export interface ResendConfirmationEmailResult {
  sent: boolean;
  cooldown_remaining_seconds: number;
}

/**
 * Renvoie le mail d'activation à un utilisateur en attente de confirmation d'email.
 *
 * - Respecte un cooldown de `RESEND_CONFIRMATION_EMAIL_COOLDOWN_MS` entre deux envois,
 *   sauf si `bypassCooldown` est passé (route admin).
 * - Le verrou est posé de façon atomique via un updateOne conditionnel avant
 *   l'envoi effectif, ce qui empêche les doubles envois en cas d'appels concurrents.
 * - Choisit le template selon le type de compte :
 *   - `activation_cfa` si `organisation_role` est défini (flow CFA v2)
 *   - `activation_user` sinon (flow legacy)
 */
export async function resendConfirmationEmail(
  userId: string | ObjectId,
  opts?: { bypassCooldown?: boolean }
): Promise<ResendConfirmationEmailResult> {
  const user = await getUserById(new ObjectId(userId));

  if (user.account_status !== "PENDING_EMAIL_VALIDATION") {
    return { sent: false, cooldown_remaining_seconds: 0 };
  }

  const now = new Date();

  if (opts?.bypassCooldown) {
    await usersMigrationDb().updateOne({ _id: user._id }, { $set: { last_activation_email_sent_at: now } });
  } else {
    const threshold = new Date(now.getTime() - RESEND_CONFIRMATION_EMAIL_COOLDOWN_MS);
    const { modifiedCount } = await usersMigrationDb().updateOne(
      {
        _id: user._id,
        account_status: "PENDING_EMAIL_VALIDATION",
        $or: [
          { last_activation_email_sent_at: { $exists: false } },
          { last_activation_email_sent_at: { $lt: threshold } },
        ],
      },
      { $set: { last_activation_email_sent_at: now } }
    );

    if (modifiedCount === 0) {
      const current = await usersMigrationDb().findOne(
        { _id: user._id },
        { projection: { last_activation_email_sent_at: 1 } }
      );
      const lastSentAt = current?.last_activation_email_sent_at;
      const remainingMs = lastSentAt
        ? Math.max(0, RESEND_CONFIRMATION_EMAIL_COOLDOWN_MS - (now.getTime() - lastSentAt.getTime()))
        : 0;
      return {
        sent: false,
        cooldown_remaining_seconds: Math.ceil(remainingMs / 1000),
      };
    }
  }

  if (user.organisation_role) {
    await sendEmail(user.email, "activation_cfa", {
      recipient: { prenom: user.prenom, nom: user.nom },
      activationToken: createActivationToken(user.email),
      isAdmin: user.organisation_role === "admin",
    });
  } else {
    await sendEmail(user.email, "activation_user", {
      recipient: {
        civility: user.civility,
        nom: user.nom,
        prenom: user.prenom,
      },
      tdbEmail: config.email,
      activationToken: createActivationToken(user.email),
    });
  }

  return { sent: true, cooldown_remaining_seconds: 0 };
}
