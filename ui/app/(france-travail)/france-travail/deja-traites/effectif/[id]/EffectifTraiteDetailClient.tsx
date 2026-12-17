"use client";

import { Alert } from "@codegouvfr/react-dsfr/Alert";
import { useParams, useSearchParams } from "next/navigation";
import { useMemo, useCallback } from "react";

import sharedStyles from "@/app/_components/france-travail/effectif/EffectifDetail.module.css";
import { EffectifFicheResume } from "@/app/_components/france-travail/effectif/EffectifFicheResume";
import { FTEffectifPageHeader } from "@/app/_components/france-travail/FTEffectifPageHeader";
import { FTEffectifParcours } from "@/app/_components/france-travail/FTEffectifParcours";
import { useEffectifDetail, useArborescence } from "@/app/_components/france-travail/hooks/useFranceTravailQueries";
import type { FranceTravailSituation } from "@/app/_components/france-travail/types";
import {
  getDureeBadgeProps,
  calculateJoursSansContrat,
  mapSecteursFromFtData,
  getSecteurLibelle,
  getSituationLabel,
  getFirstNonNullFtData,
} from "@/app/_components/france-travail/utils";
import { DsfrLink } from "@/app/_components/link/DsfrLink";
import { PageWithSidebarSkeleton } from "@/app/_components/suspense/LoadingSkeletons";
import { formatDate } from "@/app/_utils/date.utils";

import styles from "./EffectifTraiteDetailClient.module.css";

export default function EffectifTraiteDetailClient() {
  const params = useParams();
  const searchParams = useSearchParams();

  const id = params?.id as string | undefined;
  const search = searchParams?.get("search") || undefined;
  const mois = searchParams?.get("mois") || undefined;

  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (mois) params.set("mois", mois);
    return params.toString();
  }, [search, mois]);

  const queryString = useMemo(() => {
    const str = buildQueryString();
    return str ? `?${str}` : "";
  }, [buildQueryString]);

  const { data, isLoading, error } = useEffectifDetail(id || null, {
    nom_liste: "traite",
    search,
    mois,
  });

  const { data: arborescenceData } = useArborescence();

  const effectif = data?.effectif;

  const joursSansContrat = useMemo(
    () => calculateJoursSansContrat(effectif?.date_inscription),
    [effectif?.date_inscription]
  );

  const badgeStyle = useMemo(() => getDureeBadgeProps(joursSansContrat), [joursSansContrat]);

  const secteurs = useMemo(() => {
    if (!arborescenceData || !effectif?.ft_data) return [];
    return mapSecteursFromFtData(effectif.ft_data, arborescenceData.a_traiter.secteurs);
  }, [arborescenceData, effectif?.ft_data]);

  const suiviData = useMemo(() => {
    if (!effectif?.ft_data || !arborescenceData) return null;

    const entry = getFirstNonNullFtData(effectif.ft_data);
    if (!entry) return null;

    const [codeSecteur, data] = entry as [
      string,
      { created_at?: string; situation?: FranceTravailSituation; commentaire?: string } | null,
    ];
    const secteurLibelle = getSecteurLibelle(codeSecteur, arborescenceData.a_traiter.secteurs);

    return {
      dateTraitement: data?.created_at,
      secteur: secteurLibelle,
      situation: data?.situation,
      commentaire: data?.commentaire,
    };
  }, [effectif?.ft_data, arborescenceData]);

  if (error) {
    return <Alert severity="error" title="Erreur" description="Impossible de charger les détails de l'effectif." />;
  }

  if (isLoading) {
    return <PageWithSidebarSkeleton />;
  }

  if (!effectif) {
    return (
      <Alert
        severity="error"
        title="Effectif introuvable"
        description="Cet effectif n'existe pas ou n'est plus disponible."
      />
    );
  }

  return (
    <div className={sharedStyles.pageContainer}>
      <div className={sharedStyles.navigationContainer}>
        <DsfrLink
          href={`/france-travail/deja-traites${queryString}`}
          className="fr-link--icon-left fr-icon-arrow-left-s-line"
          arrow="none"
        >
          <u>Retour à la liste des dossiers traités</u>
        </DsfrLink>

        <FTEffectifPageHeader
          previous={data?.previous}
          next={data?.next}
          total={data?.total}
          currentIndex={data?.currentIndex}
          isLoading={isLoading}
          buildQueryString={buildQueryString}
        />
      </div>

      <div className={sharedStyles.content}>
        <div className={sharedStyles.parcoursColumn}>
          <FTEffectifParcours effectif={effectif} />
        </div>

        <EffectifFicheResume effectif={effectif} badgeStyle={badgeStyle} secteurs={secteurs} />

        <div className={sharedStyles.rightColumn}>
          <div className={styles.suiviSection}>
            <div className={styles.suiviHeader}>
              <h2 className={styles.suiviTitle}>Suivi France Travail</h2>
              <p className="fr-badge fr-badge--success" aria-label="Effectif traité">
                <span className={styles.badgeText}>TRAITÉ</span>
              </p>
            </div>

            {suiviData && (
              <>
                <p className={styles.suiviSubtitle}>
                  Traité le {formatDate(suiviData.dateTraitement)}, Secteur : <strong>{suiviData.secteur}</strong>
                </p>

                <div className={styles.suiviContent}>
                  <div className={styles.suiviBlock}>
                    <p className={styles.suiviBlockTitle}>Retour sur la prise de contact</p>
                    <div className={styles.suiviValue}>
                      {suiviData.situation ? getSituationLabel(suiviData.situation) : "-"}
                    </div>
                  </div>

                  <div className={styles.suiviBlock}>
                    <p className={styles.suiviBlockTitle}>Commentaire</p>
                    <div className={styles.suiviValue}>{suiviData.commentaire || "-"}</div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
