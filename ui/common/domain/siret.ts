import { SIRET_REGEX } from "shared";

export const validateSiret = (siret: string | null | undefined) => Boolean(siret) && SIRET_REGEX.test(siret ?? "");
