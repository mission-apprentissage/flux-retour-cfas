import type { CreateIndexesOptions, IndexSpecification } from "mongodb";

import { zEffectif } from "./effectifs.model";
import { zEffectifDECA } from "./effectifsDECA.model";
import { zSipaUser } from "./sipaUsers.model";

const sipaVnextUsersIndexes: [IndexSpecification, CreateIndexesOptions][] = [[{ username: 1 }, { unique: true }]];

export const sipaVnextUsersModelDescriptor = {
  zod: zSipaUser,
  indexes: sipaVnextUsersIndexes,
  collectionName: "sipaVnextUsers",
};

export const sipaVnextEffectifsModelDescriptor = {
  zod: zEffectif,
  indexes: [] as [IndexSpecification, CreateIndexesOptions][],
  collectionName: "sipaVnextEffectifs",
};

export const sipaVnextEffectifsDECAModelDescriptor = {
  zod: zEffectifDECA,
  indexes: [] as [IndexSpecification, CreateIndexesOptions][],
  collectionName: "sipaVnextEffectifsDECA",
};
