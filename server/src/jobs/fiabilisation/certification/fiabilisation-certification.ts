import { captureException } from "@sentry/node";
import type { ICertification } from "api-alternance-sdk";
import { zCfd, zRncp } from "api-alternance-sdk/internal";
import type { IEffectif } from "shared/models";

import { getNiveauFormationLibelle } from "@/common/actions/formations.actions";
import {
  getCfdInfo,
  getRncpInfo,
  signalerEchecApiAlternance,
  signalerSuccesApiAlternance,
} from "@/common/apis/apiAlternance/apiAlternance";
import { apiAlternanceClient } from "@/common/apis/apiAlternance/client";
import { estErreurApiAlternance } from "@/common/apis/apiAlternance/clientResilient";
import logger from "@/common/logger";

type IFormation = {
  cfd?: string | null;
  rncp?: string | null;
  date_entree?: Date | null;
  date_fin?: Date | null;
  periode?: [number, number];
};

function isWithRange(date: Date | null, range: { debut: Date | null; fin: Date | null }): boolean {
  // If date is null, we assume it's valid
  if (date === null) {
    return true;
  }

  if (range.debut !== null && range.debut.getTime() > date.getTime()) {
    return false;
  }

  if (range.fin !== null && range.fin.getTime() < date.getTime()) {
    return false;
  }

  return true;
}

function isSessionValidForRncp(
  session: { start: Date | null; end: Date | null },
  rncp: { activation: Date | null; fin_enregistrement: Date | null } | null
): boolean {
  if (!rncp) {
    return true;
  }

  // RNCP is valid is the start date is withing activation perido
  return isWithRange(session.start, { debut: rncp.activation, fin: rncp.fin_enregistrement });
}

function isSessionValidForCfd(
  session: { start: Date | null; end: Date | null },
  cfd: { ouverture: Date | null; fermeture: Date | null } | null
): boolean {
  if (!cfd) {
    return true;
  }

  const openingRange = { debut: cfd.ouverture, fin: cfd.fermeture };
  return isWithRange(session.start, openingRange) && isWithRange(session.end, openingRange);
}

function filterCertificationContinuiteValidity(
  continuite: ICertification["continuite"],
  session: { start: Date | null; end: Date | null }
): ICertification["continuite"] {
  return {
    cfd: continuite.cfd?.filter((c) => isSessionValidForCfd(session, c)) ?? null,
    rncp: continuite.rncp?.filter((c) => isSessionValidForRncp(session, c)) ?? null,
  };
}

export function getEffectifSession(formation: IFormation): { start: Date | null; end: Date | null } {
  if (!formation) {
    return { start: null, end: null };
  }

  const { date_entree, periode, date_fin } = formation;

  if (date_entree) {
    return { start: date_entree, end: date_fin ?? null };
  }

  if (periode && periode.length > 0) {
    const [start, end] = periode;

    return { start: new Date(`${start}-01-01`), end: formation.date_fin ?? new Date(`${end}-12-31`) };
  }

  return { start: null, end: date_fin ?? null };
}

async function resolveEffectiveCFD(formation: { cfd?: string | null; rncp?: string | null }): Promise<string | null> {
  const rawCfd = formation?.cfd ?? null;

  if (rawCfd === null) {
    return null;
  }

  const cfd = rawCfd.padStart(8, "0");

  if (!zCfd.safeParse(cfd).success) {
    logger.warn({ cfd, formation }, "fiabilisation-certification: invalid cfd");
    return rawCfd;
  }

  const certifications = await apiAlternanceClient.certification.index({ identifiant: { cfd } });

  if (certifications.length === 0) {
    logger.warn({ cfd, formation }, "fiabilisation-certification: cfd non found on API alternance");
    return rawCfd;
  }

  const session = getEffectifSession(formation);

  // We check only the CFD, so we consider only CFD validity
  if (isSessionValidForCfd(session, certifications[0].periode_validite.cfd)) {
    return cfd;
  }

  const continuite = filterCertificationContinuiteValidity(certifications[0].continuite, session);

  if (!continuite.cfd || continuite.cfd.length === 0) {
    logger.warn({ cfd, formation }, "fiabilisation-certification: no replacement found for cfd");
    return cfd;
  }

  if (continuite.cfd.length > 1) {
    logger.warn({ cfd, continuite, formation }, "fiabilisation-certification: multiple replacement found for cfd");
    return cfd;
  }

  return continuite.cfd[0].code;
}

async function resolveEffectiveRNCP(formation: IFormation): Promise<string | null> {
  let rncp = formation?.rncp ?? null;

  if (rncp === null) {
    return null;
  }

  if (!rncp.startsWith("RNCP")) {
    rncp = `RNCP${rncp}`;
  }

  if (!zRncp.safeParse(rncp).success) {
    return rncp;
  }

  const certifications = await apiAlternanceClient.certification.index({ identifiant: { rncp } });

  if (certifications.length === 0) {
    logger.warn({ rncp, formation }, "fiabilisation-certification: rncp non found on API alternance");
    return rncp;
  }

  const session = getEffectifSession(formation);

  // We check only the RNCP, so we consider only RNCP validity
  if (isSessionValidForRncp(session, certifications[0].periode_validite.rncp)) {
    return rncp;
  }

  const continuite = filterCertificationContinuiteValidity(certifications[0].continuite, session);

  if (!continuite.rncp || continuite.rncp.length === 0) {
    logger.warn({ rncp, formation, continuite }, "fiabilisation-certification: no replacement found for rncp");
    return rncp;
  }

  if (continuite.rncp.length > 1) {
    logger.warn({ rncp, continuite, formation }, "fiabilisation-certification: multiple replacement found for rncp");
    return rncp;
  }

  return continuite.rncp[0].code;
}

export function getSessionCertification<C extends Pick<ICertification, "periode_validite" | "identifiant">>(
  session: { start: Date | null; end: Date | null },
  certifications: C[]
): C | null {
  const candidats = certifications.filter(
    (certification) =>
      isWithRange(session.start, certification.periode_validite) &&
      isSessionValidForRncp(session, certification.periode_validite.rncp) &&
      isSessionValidForCfd(session, certification.periode_validite.cfd)
  );

  if (candidats.length > 1) {
    logger.warn(
      {
        session,
        candidats: candidats.map((c) => c.identifiant),
        certifications: certifications.map((c) => c.identifiant),
      },
      "fiabilisation-certification: multiple certification found for session"
    );
  }

  return candidats[0] ?? null;
}

export async function getEffectifCertification(formation: IFormation): Promise<ICertification | null> {
  try {
    if (!formation) {
      return null;
    }

    const [cfd, rncp] = await Promise.all([resolveEffectiveCFD(formation), resolveEffectiveRNCP(formation)]);

    const filter: Parameters<typeof apiAlternanceClient.certification.index>[0]["identifiant"] = {};

    if (!cfd && !rncp) {
      return null;
    }

    if (cfd) {
      if (!zCfd.safeParse(cfd).success) {
        return null;
      }

      filter.cfd = cfd;
    }

    if (rncp) {
      if (!zRncp.safeParse(rncp).success) {
        return null;
      }

      filter.rncp = rncp;
    }

    const certifications = await apiAlternanceClient.certification.index({ identifiant: filter });
    signalerSuccesApiAlternance("getEffectifCertification");
    const session = getEffectifSession(formation);

    return getSessionCertification(session, certifications);
  } catch (err) {
    if (estErreurApiAlternance(err)) {
      // Appelé par dossier : une panne d'api-alternance ne doit remonter qu'une fois, pas une fois par dossier.
      signalerEchecApiAlternance("getEffectifCertification", err);
    } else {
      captureException(err);
    }
    logger.error({ err, formation }, "fiabilisation-certification: error while getting effectif certification");
    return null;
  }
}

export async function fiabilisationEffectifFormation<T extends Pick<IEffectif, "formation">>(
  effectif: T,
  certification: ICertification | null
): Promise<T["formation"]> {
  if (!certification) {
    // Dégradation assumée : sans ces informations, la formation reste en l'état
    // plutôt que de faire échouer l'effectif. Le wrapper a signalé la panne.
    const [cfdInfo, rncpInfo] = await Promise.all([
      effectif.formation?.cfd ? getCfdInfo(effectif.formation?.cfd).catch(() => null) : null,
      effectif.formation?.rncp ? getRncpInfo(effectif.formation?.rncp).catch(() => null) : null,
    ]);

    const niveau = cfdInfo?.niveau ?? rncpInfo?.niveau;
    const intituleLong = cfdInfo?.intitule_long ?? rncpInfo?.intitule;
    const niveauLibelle = niveau ? getNiveauFormationLibelle(niveau) : null;
    return {
      ...effectif.formation,
      ...(intituleLong && { libelle_long: intituleLong }),
      ...(niveau && { niveau }),
      ...(niveauLibelle && { niveau_libelle: niveauLibelle }),
    };
  }

  const niveau = certification.intitule.niveau.rncp?.europeen ?? certification.intitule.niveau.cfd?.europeen ?? null;

  return {
    ...effectif.formation,
    cfd: certification.identifiant.cfd,
    rncp: certification.identifiant.rncp,
    libelle_long:
      certification.intitule.cfd?.long ?? certification.intitule.rncp ?? effectif.formation?.libelle_long ?? null,
    libelle_court:
      certification.intitule.cfd?.court ?? certification.intitule.rncp ?? effectif.formation?.libelle_court ?? null,
    niveau,
    niveau_libelle: getNiveauFormationLibelle(niveau),
  };
}
