import { Filter, RootFilterOperators } from "mongodb";
import { z } from "zod";

import { zCommaSeparated } from "@/common/validation/commaSeparated";

const territoireFiltersSchema = {
  organisme_regions: zCommaSeparated(z.string()).optional(),
  organisme_departements: zCommaSeparated(z.string()).optional(),
  organisme_academies: zCommaSeparated(z.string()).optional(),
  organisme_bassinsEmploi: zCommaSeparated(z.string()).optional(),
};

const dateFiltersSchema = {
  date: z.preprocess((v: unknown) => (typeof v === "string" ? new Date(v) : (v ?? new Date())), z.date()),
};

export const effectifsFiltersTerritoireSchema = {
  ...territoireFiltersSchema,
  ...dateFiltersSchema,
};

export type EffectifsFiltersTerritoire = z.infer<z.ZodObject<typeof effectifsFiltersTerritoireSchema>>;

export function combineFilters<T>(...filters: Filter<T>[]): RootFilterOperators<T> {
  const nonEmptyFilters = filters.filter((f) => Object.keys(f).length > 0);

  if (nonEmptyFilters.length === 0) return {};

  return {
    $and: nonEmptyFilters,
  };
}
