"use client";

import { Button } from "@codegouvfr/react-dsfr/Button";
import { Tooltip } from "@codegouvfr/react-dsfr/Tooltip";
import { useFormik } from "formik";
import Image from "next/image";
import { ReactNode, useEffect, useRef, useState } from "react";
import { IEffectifMissionLocale, SITUATION_ENUM } from "shared";
import { CFA_COLLAB_AUTO_SEND_DELAI_DAYS } from "shared/constants/collaboration";

import { EffectifStatusBadge } from "@/app/_components/ruptures/shared/ui/EffectifStatusBadge";
import { useAuth } from "@/app/_context/UserContext";
import { usePlausibleAppTracking } from "@/app/_hooks/plausible";
import { formatDate } from "@/app/_utils/date.utils";

import { CollapsibleDetail } from "../../shared/collaboration/CollapsibleDetail";
import { DossierTraiteBubble } from "../../shared/collaboration/DossierTraiteBubble";
import {
  buildLogEvents,
  formatTimelineDate,
  getEventIcon,
  TimelineEvent,
  toDate,
} from "../../shared/collaboration/timeline.utils";
import { withSharedStyles } from "../../shared/collaboration/withSharedStyles";

import { useMlUpdateEffectif } from "./hooks";
import localStyles from "./MlCollaborationDetail.module.css";
import { FormValues, mapFormToPayload } from "./MlSuiviDossierColumn.utils";

const styles = withSharedStyles(localStyles);

function buildSuiviTimeline(effectif: IEffectifMissionLocale["effectif"], ctx: { userId?: string }): TimelineEvent[] {
  const events: TimelineEvent[] = [];

  if (effectif.date_rupture) {
    const date = toDate(effectif.date_rupture);

    events.push({
      date,
      title: "Rupture du contrat d'apprentissage",
      subtext: effectif.transmitted_at
        ? effectif.source === "DECA"
          ? `Donnée captée depuis DECA le ${formatDate(effectif.transmitted_at)}`
          : `Donnée transmise par le CFA le ${formatDate(effectif.transmitted_at)}`
        : undefined,
      icon: "rupture",
    });
  }

  if (effectif.nouveau_contrat && effectif.current_status?.date) {
    const date = toDate(effectif.current_status.date);
    events.push({
      date,
      title: "Nouveau contrat signé",
      subtext: effectif.transmitted_at
        ? `Donnée transmise par l'ERP du CFA le ${formatDate(effectif.transmitted_at)}`
        : undefined,
      icon: "nouveau-contrat",
    });
  }

  if (effectif.fin_de_formation && effectif.formation?.date_fin) {
    const date = toDate(effectif.formation.date_fin);
    events.push({
      date,
      title: "Fin de formation",
      subtext: effectif.transmitted_at
        ? effectif.source === "DECA"
          ? `Donnée captée depuis DECA le ${formatDate(effectif.transmitted_at)}`
          : `Donnée transmise par le CFA le ${formatDate(effectif.transmitted_at)}`
        : undefined,
      tooltip: "Le jeune peut avoir terminé sa formation ou avoir quitté le CFA sans valider son diplôme.",
      icon: "fin-de-formation",
    });
  }

  if (effectif.organisme_data?.reponse_at && effectif.organisme_data.acc_conjoint === true) {
    const date = toDate(effectif.organisme_data.reponse_at);

    events.push({
      date,
      title: "Dossier envoyé par le CFA",
      subtext: effectif.contact_cfa ? `par ${effectif.contact_cfa.prenom} ${effectif.contact_cfa.nom}` : undefined,
      icon: "partage",
    });
  } else if (!effectif.organisme_data?.acc_conjoint && effectif.transmitted_at) {
    events.push({
      date: toDate(effectif.transmitted_at),
      title: "Dossier reçu automatiquement",
      icon: "partage",
    });
  }

  if (effectif.mission_locale_logs) {
    events.push(...buildLogEvents(effectif.mission_locale_logs, { userId: ctx.userId, showCurrentUser: true }));
  }

  return events.sort((a, b) => a.date.getTime() - b.date.getTime());
}

const CONNAISSANCES_JEUNE: { value: string; label: string; hint?: string }[] = [
  {
    value: "accompagne",
    label: "Connu et déjà accompagné activement",
    hint: "Déjà en PACEA, CEJ ou suivi régulier",
  },
  {
    value: "connu",
    label: "Connu mais il n'était pas en accompagnement",
    hint: "Dans les listes RIO, décrocheurs, ou jeune qui n'a pas été vu depuis 6 mois",
  },
  { value: "inconnu", label: "Non connu de la Mission Locale" },
];

interface ChoixRadioProps {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}

function CarteRadio({ name, checked, onChange, children }: ChoixRadioProps) {
  return (
    <label className={`${styles.radioCard} ${checked ? styles.radioCardSelected : ""}`}>
      <input type="radio" name={name} className={styles.radioInput} checked={checked} onChange={onChange} />
      {children}
    </label>
  );
}

function LigneRadio({ name, checked, onChange, children }: ChoixRadioProps) {
  return (
    <label className={styles.radioListItem}>
      <input type="radio" name={name} className={styles.radioInput} checked={checked} onChange={onChange} />
      {children}
    </label>
  );
}

type ActionRecontact = NonNullable<FormValues["actionRecontact"]>;

function ChoixActionRecontact({
  valeur,
  onChoisir,
}: {
  valeur: FormValues["actionRecontact"];
  onChoisir: (action: ActionRecontact) => void;
}) {
  return (
    <>
      <hr className={styles.dossierFormSeparator} />

      <p className={`${styles.dossierFormLegend} ${styles.dossierFormLegendBold}`}>
        Que souhaitez-vous faire ?<span className={styles.required}> *</span>
      </p>

      <div className={styles.radioCardGroupVertical}>
        <CarteRadio
          name="actionRecontact"
          checked={valeur === "garder_liste"}
          onChange={() => onChoisir("garder_liste")}
        >
          <div>
            <span>
              <span aria-hidden="true">🔄</span> Garder le jeune dans ma liste &quot;À recontacter&quot;
            </span>
          </div>
        </CarteRadio>

        <CarteRadio
          name="actionRecontact"
          checked={valeur === "marquer_traite"}
          onChange={() => onChoisir("marquer_traite")}
        >
          <div>
            <span>
              <span aria-hidden="true">✅</span> Marquer le dossier du jeune comme &quot;Traité&quot;
            </span>
            <span className={styles.recommendedLabel}>• Recommandé</span>
          </div>
        </CarteRadio>
      </div>
    </>
  );
}

interface MlSuiviDossierColumnProps {
  effectif: IEffectifMissionLocale["effectif"];
}

export function MlSuiviDossierColumn({ effectif }: MlSuiviDossierColumnProps) {
  const { user } = useAuth();
  const { trackPlausibleEvent } = usePlausibleAppTracking();
  const timeline = buildSuiviTimeline(effectif, { userId: user?._id });
  // Statut courant du dossier : côté serveur uniquement. Le déduire de l'historique classait comme
  // traité tout dossier repassé « à recontacter » après un premier traitement.
  const isRecontacter = effectif.injoignable === true;
  const isDossierTraite = !effectif.a_traiter && !isRecontacter;
  // L'historique reste la source du nombre de tentatives, qui aiguille vers la 2e ou la 3e relance.
  const recontacterCount = timeline.filter((e) => e.icon === "recontacter").length;

  const mutation = useMlUpdateEffectif();
  const commentMutation = useMlUpdateEffectif();
  const hasSubmittedRef = useRef(false);

  const [lastSubmitWasRecontacter, setLastSubmitWasRecontacter] = useState(false);
  const [tentativeCalloutDismissed, setTentativeCalloutDismissed] = useState(false);

  useEffect(() => {
    return () => {
      if (!hasSubmittedRef.current) {
        trackPlausibleEvent("ml_form_abandonne");
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const collabStarted = effectif.organisme_data?.acc_conjoint === true;
  const cfaIsTdbUser = !!effectif.organisme?.ml_beta_activated_at;
  const daysSinceRupture = effectif.date_rupture
    ? (Date.now() - new Date(effectif.date_rupture).getTime()) / (1000 * 60 * 60 * 24)
    : 0;

  // ML peut traiter si :
  // - collab active (CFA a envoyé le dossier)
  // - CFA non utilisateur TDB (pas de collab possible)
  // - effectif grandfathéré (créé avant l'activation du CFA sur TDB ou sa dernière reprise)
  // - collaboration du CFA suspendue pour inactivité
  // - délai de grâce écoulé depuis la rupture : même seuil que la visibilité côté ML
  const canProcessDossier =
    collabStarted ||
    !cfaIsTdbUser ||
    !!effectif.is_grandfathered ||
    !!effectif.organisme?.collab_suspended_at ||
    daysSinceRupture >= CFA_COLLAB_AUTO_SEND_DELAI_DAYS;
  const isStandaloneMode = canProcessDossier && !collabStarted;

  const showForm = canProcessDossier && !isDossierTraite && !isRecontacter && !mutation.isSuccess;
  const showRecontacterForm = canProcessDossier && isRecontacter;
  const showCommentForm =
    canProcessDossier && (isDossierTraite || (mutation.isSuccess && !lastSubmitWasRecontacter)) && !isRecontacter;
  const [postComment, setPostComment] = useState("");
  const mutationTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const commentTimerRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    return () => {
      if (mutationTimerRef.current) clearTimeout(mutationTimerRef.current);
      if (commentTimerRef.current) clearTimeout(commentTimerRef.current);
    };
  }, []);

  const formik = useFormik<FormValues>({
    initialValues: {
      contactReussi: null,
      rdvPris: null,
      situationNon: null,
      situationNonContact: null,
      problemeRecontact: null,
      actionRecontact: null,
      situationJeune: null,
      commentaire: "",
    },
    validateOnMount: true,
    validate: (values) => {
      const errors: Record<string, string> = {};
      if (values.contactReussi === null) errors.contactReussi = "Requis";
      if (values.contactReussi === true) {
        if (values.rdvPris === null) errors.rdvPris = "Requis";
        if (values.rdvPris === false && values.situationNon === null) errors.situationNon = "Requis";
        if (values.situationJeune === null) errors.situationJeune = "Requis";
        // Un RDV pris sur une collaboration doit revenir au CFA avec les prochaines actions.
        if (collabStarted && values.rdvPris === true && !values.commentaire.trim()) errors.commentaire = "Requis";
      }
      if (values.contactReussi === false) {
        if (showRecontacterForm) {
          if (values.problemeRecontact === null) errors.problemeRecontact = "Requis";
          if (values.problemeRecontact === "autre" && !values.commentaire.trim()) errors.commentaire = "Requis";
          if (values.actionRecontact === null) errors.actionRecontact = "Requis";
        } else if (effectif.nouveau_contrat) {
          if (values.actionRecontact === null) errors.actionRecontact = "Requis";
          if (values.situationJeune === null) errors.situationJeune = "Requis";
        } else {
          if (values.situationNonContact === null) errors.situationNonContact = "Requis";
          if (values.situationJeune === null) errors.situationJeune = "Requis";
        }
      }
      return errors;
    },
    onSubmit: (values) => {
      const payload = mapFormToPayload(values, showRecontacterForm, !!effectif.nouveau_contrat);
      const isRecontacterPayload = payload.situation === SITUATION_ENUM.CONTACTE_SANS_RETOUR;
      setLastSubmitWasRecontacter(isRecontacterPayload);
      mutation.mutate(
        { effectifId: effectif.id.toString(), data: payload },
        {
          onSuccess: () => {
            hasSubmittedRef.current = true;
            trackPlausibleEvent("ml_form_valider_enregistrer");
            if (isRecontacterPayload) {
              trackPlausibleEvent("ml_dossier_a_recontacter");
              formik.resetForm();
              mutationTimerRef.current = setTimeout(() => mutation.reset(), 2000);
            } else {
              trackPlausibleEvent("ml_dossier_traite");
            }
          },
        }
      );
    },
  });

  const { contactReussi } = formik.values;
  const commentaireRequis = collabStarted && contactReussi === true && formik.values.rdvPris === true;
  const commentaireEnErreur = formik.submitCount > 0 && !!formik.errors.commentaire;
  // Le bouton ne reste bloqué que sur les questions du tunnel : le commentaire manquant doit
  // pouvoir être soumis pour que le champ se signale.
  const questionsIncompletes = Object.keys(formik.errors).some((champ) => champ !== "commentaire");
  const isFormExpanded = (showForm || showRecontacterForm) && contactReussi !== null;

  const choisirActionRecontact = (action: ActionRecontact) => {
    formik.setFieldValue("actionRecontact", action);
    if (action === "marquer_traite") {
      trackPlausibleEvent("ml_form_marquer_traite");
    }
  };

  const choisirProblemeRecontact = (probleme: NonNullable<FormValues["problemeRecontact"]>) => {
    formik.setValues({
      ...formik.values,
      problemeRecontact: probleme,
      actionRecontact: null,
      commentaire: "",
    });
  };

  return (
    <div className={`${styles.suiviColumn} ${isFormExpanded ? styles.suiviColumnExpanded : ""}`}>
      <div className={styles.columnHeader}>
        <span>Suivi du dossier</span>
        <EffectifStatusBadge effectif={{ ...effectif, nouveau_contrat: false }} />
      </div>

      {!isFormExpanded && (
        <>
          {timeline.length > 0 ? (
            <div className={styles.suiviTimeline}>
              {timeline.map((event, index) => (
                <div key={`${event.title}-${index}`} className={styles.suiviEvent}>
                  <div className={styles.suiviEventIcon}>{getEventIcon(event.icon, styles)}</div>
                  <div className={styles.suiviEventBody}>
                    <div className={styles.suiviEventHeader}>
                      <p className={styles.suiviEventTitle}>{event.title}</p>
                      <p className={styles.suiviEventDate}>{formatTimelineDate(event.date)}</p>
                    </div>
                    {event.log &&
                    (event.icon === "traite" || event.icon === "recontacter" || event.icon === "injoignable") ? (
                      <CollapsibleDetail subtext={event.subtext} subtextClassName={styles.suiviEventSubtext}>
                        <DossierTraiteBubble log={event.log} />
                      </CollapsibleDetail>
                    ) : event.log && event.icon === "commentaire" && event.log.commentaires ? (
                      <CollapsibleDetail subtext={event.subtext} subtextClassName={styles.suiviEventSubtext}>
                        <p className={styles.suiviCommentText}>{event.log.commentaires}</p>
                      </CollapsibleDetail>
                    ) : (
                      event.subtext && (
                        <p className={styles.suiviEventSubtext}>
                          {event.subtext}
                          {event.tooltip &&
                            (event.icon === "fin-de-formation" ? (
                              <>
                                {" • "}
                                <span className={styles.suiviEventInfoLabel}>Infos</span>{" "}
                                <Tooltip kind="hover" title={event.tooltip} />
                              </>
                            ) : (
                              <>
                                {" "}
                                <Tooltip kind="hover" title={event.tooltip} />
                              </>
                            ))}
                        </p>
                      )
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className={styles.emptyTimeline}>Aucun événement à afficher.</p>
          )}
        </>
      )}

      {showCommentForm && (
        <div className={styles.postCommentFormWrapper}>
          <div className={styles.postCommentForm}>
            <p className={styles.postCommentTitle}>Du nouveau sur le dossier ?</p>
            <div className={styles.postCommentFormContent}>
              <p className={styles.dossierFormLegend}>
                <span aria-hidden="true">{"📝 "}</span>
                <strong>Décrivez la nouvelle situation</strong>
              </p>
              <p className={styles.postCommentSubtitle}>
                Exemple : Compte rendu d&apos;un rdv pris, information d&apos;absence a un rdv convenu, information de
                nouveau projet construit...
              </p>
              <textarea
                className={styles.commentaireTextarea}
                placeholder="Écrivez ici"
                aria-label="Décrivez la nouvelle situation"
                value={postComment}
                onChange={(e) => setPostComment(e.target.value)}
              />
            </div>
            {commentMutation.isError && (
              <p className={styles.formError}>Une erreur est survenue. Veuillez réessayer.</p>
            )}
            {commentMutation.isSuccess && <p className={styles.formSuccess}>Commentaire envoyé.</p>}
            <Button
              type="button"
              priority={postComment.trim() ? "primary" : "secondary"}
              disabled={!postComment.trim() || commentMutation.isPending}
              className={`${styles.dossierFormButton} ${!postComment.trim() || commentMutation.isPending ? styles.dossierFormButtonDisabled : ""}`}
              onClick={() => {
                commentMutation.mutate(
                  { effectifId: effectif.id.toString(), data: { commentaires: postComment.trim() } },
                  {
                    onSuccess: () => {
                      setPostComment("");
                      commentTimerRef.current = setTimeout(() => commentMutation.reset(), 3000);
                    },
                  }
                );
              }}
            >
              {commentMutation.isPending ? "Envoi en cours..." : "Envoyer le commentaire"}
            </Button>
          </div>
        </div>
      )}

      {(showForm || showRecontacterForm) && (
        <form
          onSubmit={formik.handleSubmit}
          className={
            isFormExpanded
              ? styles.dossierFormExpanded
              : showRecontacterForm
                ? styles.dossierFormBottom
                : styles.dossierForm
          }
        >
          <p className={styles.dossierFormTitle}>Du nouveau sur le dossier ?</p>

          <fieldset className={styles.radioFieldset}>
            <legend className={styles.dossierFormLegend}>
              <span aria-hidden="true">{"📞 ✉️ "}</span>
              <strong>J&apos;ai réussi à joindre le jeune</strong> <em>(ou son responsable légal)</em>
              <span className={styles.required}> *</span>
            </legend>
            <p className={styles.dossierFormHint}>
              Si vous avez tenté de joindre le jeune, laissé un message vocal ou un mail sans réponse, répondez non
            </p>

            <div className={styles.radioCardGroup}>
              <CarteRadio
                name="contactReussi"
                checked={contactReussi === true}
                onChange={() => {
                  formik.setValues({
                    ...formik.values,
                    contactReussi: true,
                    situationNonContact: null,
                    situationJeune: null,
                    commentaire: "",
                  });
                  trackPlausibleEvent("ml_form_contact_renseigne", undefined, { reussi: true });
                }}
              >
                Oui
              </CarteRadio>
              <CarteRadio
                name="contactReussi"
                checked={contactReussi === false}
                onChange={() => {
                  formik.setValues({
                    ...formik.values,
                    contactReussi: false,
                    rdvPris: null,
                    situationNon: null,
                    situationJeune: null,
                    commentaire: "",
                  });
                  trackPlausibleEvent("ml_form_contact_renseigne", undefined, { reussi: false });
                }}
              >
                Non
              </CarteRadio>
            </div>
          </fieldset>

          {contactReussi === false && effectif.nouveau_contrat && (
            <div className={styles.nouveauContratCallout}>
              <p className={styles.nouveauContratCalloutTitle}>
                <i className="fr-icon-info-fill fr-icon--sm" />
                Le jeune a signé un nouveau contrat
              </p>
              <p className={styles.nouveauContratCalloutBody}>
                Le jeune pourrait toujours avoir des difficultés et des freins périphériques matériels ou sociaux. Sur
                ce dossier si vous souhaitez tenter de joindre le jeune gardez-le dans votre liste{" "}
                <strong>&quot;🔄 À recontacter&quot;</strong>. Sinon vous pouvez dès à présent marquer son dossier comme{" "}
                <strong>&quot;✅ Traité&quot;</strong>.
              </p>
            </div>
          )}

          {contactReussi === false && effectif.nouveau_contrat && (
            <ChoixActionRecontact valeur={formik.values.actionRecontact} onChoisir={choisirActionRecontact} />
          )}

          {contactReussi === false && !showRecontacterForm && !effectif.nouveau_contrat && (
            <>
              <hr className={styles.dossierFormSeparator} />

              <p className={`${styles.dossierFormLegend} ${styles.dossierFormLegendBold}`}>
                <span aria-hidden="true">{"🔍 "}</span>
                Quelle est la situation ?<span className={styles.required}> *</span>
              </p>

              <div className={styles.radioCardGroupVertical}>
                <CarteRadio
                  name="situationNonContact"
                  checked={formik.values.situationNonContact === "tentative_relancer"}
                  onChange={() => {
                    formik.setValues({
                      ...formik.values,
                      situationNonContact: "tentative_relancer",
                      situationJeune: null,
                      commentaire: "",
                    });
                    trackPlausibleEvent("ml_form_contact_non_situation", undefined, { motif: "tentative_relancer" });
                  }}
                >
                  <span aria-hidden="true">🔄</span> À recontacter plus tard
                </CarteRadio>

                {formik.values.situationNonContact === "tentative_relancer" && !tentativeCalloutDismissed && (
                  <div className={styles.tentativeCallout}>
                    <div className={styles.tentativeCalloutHeader}>
                      <p className={styles.tentativeCalloutTitle}>
                        <i
                          className={`fr-icon-info-fill fr-icon--sm ${styles.tentativeCalloutIcon}`}
                          aria-hidden="true"
                        />{" "}
                        Nous envoyons automatiquement un message à{" "}
                        <span className={styles.tentativeCalloutPrenom}>{effectif.prenom}</span> pour le notifier de
                        votre tentative de contact.
                      </p>
                      <button
                        type="button"
                        className={styles.tentativeCalloutClose}
                        aria-label="Fermer"
                        onClick={() => setTentativeCalloutDismissed(true)}
                      >
                        ×
                      </button>
                    </div>
                    <p className={styles.tentativeCalloutBody}>
                      L&apos;équipe Tableau de Bord vous notifiera de sa réponse si il ou elle précise vouloir être
                      recontacté·e ou non.
                    </p>
                  </div>
                )}

                <CarteRadio
                  name="situationNonContact"
                  checked={formik.values.situationNonContact === "mauvaises_coordonnees"}
                  onChange={() => {
                    formik.setValues({
                      ...formik.values,
                      situationNonContact: "mauvaises_coordonnees",
                      situationJeune: null,
                      commentaire: "",
                    });
                    trackPlausibleEvent("ml_form_contact_non_situation", undefined, {
                      motif: "mauvaises_coordonnees",
                    });
                  }}
                >
                  <span aria-hidden="true">❌</span> Mauvaises coordonnées / Injoignable
                </CarteRadio>
              </div>
            </>
          )}

          {contactReussi === false && showRecontacterForm && recontacterCount < 2 && (
            <>
              <hr className={styles.dossierFormSeparator} />

              <p className={`${styles.dossierFormLegend} ${styles.dossierFormLegendBold}`}>
                <span aria-hidden="true">{"🔍 "}</span>
                C&apos;est la 2e fois que vous essayez de joindre ce jeune, quel est le problème selon vous ?
                <span className={styles.required}> *</span>
              </p>

              <div className={styles.radioCardGroupVertical}>
                <CarteRadio
                  name="problemeRecontact"
                  checked={formik.values.problemeRecontact === "mauvaises_coordonnees"}
                  onChange={() => choisirProblemeRecontact("mauvaises_coordonnees")}
                >
                  <span aria-hidden="true">❌</span> Mauvaises coordonnées
                </CarteRadio>

                <CarteRadio
                  name="problemeRecontact"
                  checked={formik.values.problemeRecontact === "ne_souhaite_pas"}
                  onChange={() => choisirProblemeRecontact("ne_souhaite_pas")}
                >
                  <span aria-hidden="true">❌</span> Le jeune ne souhaite pas répondre
                </CarteRadio>

                <CarteRadio
                  name="problemeRecontact"
                  checked={formik.values.problemeRecontact === "autre"}
                  onChange={() => choisirProblemeRecontact("autre")}
                >
                  Autre (précisions obligatoires)
                </CarteRadio>
              </div>

              {formik.values.problemeRecontact === "autre" && (
                <>
                  <textarea
                    name="commentaire"
                    className={`${styles.commentaireTextarea} ${commentaireEnErreur ? styles.commentaireTextareaErreur : ""}`}
                    placeholder="Précisez le problème rencontré"
                    aria-label="Précisez le problème rencontré"
                    aria-invalid={commentaireEnErreur}
                    value={formik.values.commentaire}
                    onChange={formik.handleChange}
                  />
                  {commentaireEnErreur && <p className={styles.formError}>Précisez le problème rencontré.</p>}
                </>
              )}

              {formik.values.problemeRecontact !== null && (
                <ChoixActionRecontact valeur={formik.values.actionRecontact} onChoisir={choisirActionRecontact} />
              )}
            </>
          )}

          {contactReussi === false && showRecontacterForm && recontacterCount >= 2 && (
            <>
              <hr className={styles.dossierFormSeparator} />

              <p className={styles.recontacteText}>
                Vous avez déjà essayé de contacter le jeune à plusieurs reprises. Nous vous conseillons de marquer son
                dossier comme traité.
              </p>

              <div className={styles.recontacteImageWrapper}>
                <Image
                  src="/images/recontacte.png"
                  alt="À recontacter vers Traité"
                  width={0}
                  height={0}
                  sizes="100%"
                  className={localStyles.illustrationFluide}
                />
              </div>

              <p className={styles.recontacteText}>Que souhaitez-vous faire ?</p>

              <div className={styles.recontacteButtons}>
                <Button
                  type="button"
                  priority="primary"
                  className={styles.dossierFormButton}
                  disabled={mutation.isPending}
                  onClick={() => {
                    hasSubmittedRef.current = true;
                    mutation.mutate({
                      effectifId: effectif.id.toString(),
                      data: { situation: SITUATION_ENUM.INJOIGNABLE_APRES_RELANCES },
                    });
                  }}
                >
                  {mutation.isPending ? "Envoi en cours..." : "Confirmer et marquer comme traité"}
                </Button>
                <Button
                  type="button"
                  priority="secondary"
                  className={styles.dossierFormButton}
                  onClick={() => formik.resetForm()}
                >
                  Revenir plus tard
                </Button>
              </div>

              {mutation.isError && <p className={styles.formError}>Une erreur est survenue. Veuillez réessayer.</p>}
              {mutation.isSuccess && <p className={styles.formSuccess}>Enregistré avec succès.</p>}
            </>
          )}

          {contactReussi === true && (
            <>
              <hr className={styles.dossierFormSeparator} />

              <p className={`${styles.dossierFormLegend} ${styles.dossierFormLegendBold}`}>
                <span aria-hidden="true">{"📅 "}</span>
                Nous avons <span className={styles.highlight}>pris un RDV</span> pour commencer ou poursuivre un
                accompagnement à la Mission Locale
                <span className={styles.required}> *</span>
              </p>

              <div className={styles.radioCardGroup}>
                <CarteRadio
                  name="rdvPris"
                  checked={formik.values.rdvPris === true}
                  onChange={() => {
                    formik.setFieldValue("rdvPris", true);
                    trackPlausibleEvent("ml_form_rdv_pris");
                  }}
                >
                  Oui
                </CarteRadio>
                <CarteRadio
                  name="rdvPris"
                  checked={formik.values.rdvPris === false}
                  onChange={() => {
                    formik.setFieldValue("rdvPris", false);
                    trackPlausibleEvent("ml_form_rdv_non_pris");
                  }}
                >
                  Non
                </CarteRadio>
              </div>
            </>
          )}

          {contactReussi === true && formik.values.rdvPris === false && (
            <>
              <hr className={styles.dossierFormSeparator} />

              <p className={`${styles.dossierFormLegend} ${styles.dossierFormLegendBold}`}>
                Quelle est la situation du jeune ?<span className={styles.required}> *</span>
              </p>

              <div className={styles.radioListGroup}>
                {[
                  {
                    value: "contrat_apprentissage",
                    emoji: "✅",
                    label: "Le jeune est déjà en contrat d'apprentissage",
                  },
                  { value: "cdi_cdd", emoji: "✅", label: "Le jeune a signé un CDI ou un CDD" },
                  {
                    value: "cherche_contrat",
                    emoji: "🔍",
                    label: "Le jeune cherche toujours un contrat mais ne souhaite pas l'aide de la Mission Locale",
                  },
                  {
                    value: "reorientation",
                    emoji: "🧭",
                    label: "Le jeune se réoriente mais ne veut pas être aidé par la Mission Locale",
                  },
                  { value: "ne_veut_pas", emoji: "❌", label: "Ne veut pas être accompagné", danger: true },
                  { value: "autre", label: "Autre chose ?", hint: "Un déménagement ?" },
                ].map((option) => (
                  <LigneRadio
                    key={option.value}
                    name="situationNon"
                    checked={formik.values.situationNon === option.value}
                    onChange={() => {
                      formik.setFieldValue("situationNon", option.value);
                      trackPlausibleEvent("ml_form_situation_selectionnee", undefined, { situation: option.value });
                      if (option.value === "ne_veut_pas") {
                        trackPlausibleEvent("ml_form_situation_no_accompagnement");
                      }
                    }}
                  >
                    <div>
                      <span
                        className={`${styles.radioListLabel} ${"danger" in option && option.danger ? styles.radioListLabelDanger : ""}`}
                      >
                        {"emoji" in option && <span aria-hidden="true">{option.emoji} </span>}
                        {option.label}
                      </span>
                      {option.hint && <span className={styles.radioListHint}>{option.hint}</span>}
                    </div>
                  </LigneRadio>
                ))}
              </div>
            </>
          )}

          {((contactReussi === true && formik.values.rdvPris !== null) ||
            (contactReussi === false &&
              !showRecontacterForm &&
              !effectif.nouveau_contrat &&
              formik.values.situationNonContact !== null) ||
            (contactReussi === false && effectif.nouveau_contrat && formik.values.actionRecontact !== null)) && (
            <>
              <hr className={styles.dossierFormSeparator} />

              <p className={`${styles.dossierFormLegend} ${styles.dossierFormLegendBold}`}>
                Le jeune était-il déjà accompagné par votre Mission Locale ?<span className={styles.required}> *</span>
              </p>

              <div className={styles.radioListGroup}>
                {CONNAISSANCES_JEUNE.map((option) => (
                  <LigneRadio
                    key={option.value}
                    name="situationJeune"
                    checked={formik.values.situationJeune === option.value}
                    onChange={() => {
                      formik.setFieldValue("situationJeune", option.value);
                      trackPlausibleEvent("ml_form_connaissance_jeune", undefined, { connaissance: option.value });
                    }}
                  >
                    <div>
                      <span className={styles.radioListLabel}>{option.label}</span>
                      {option.hint && <span className={styles.radioListHint}>{option.hint}</span>}
                    </div>
                  </LigneRadio>
                ))}
              </div>
            </>
          )}

          {contactReussi !== null &&
            formik.values.situationJeune !== null &&
            !(showRecontacterForm && contactReussi === false) && (
              <>
                <hr className={styles.dossierFormSeparator} />

                <p className={styles.dossierFormLegend}>
                  <span aria-hidden="true">{"📝 "}</span>
                  {commentaireRequis ? (
                    <>
                      <strong>Détaillez les premières pistes d&apos;actions envisagées</strong>
                      <span className={styles.required}> *</span>
                    </>
                  ) : (
                    <>
                      <strong>Un commentaire à ajouter ?</strong> <em className={styles.facultatif}>Facultatif</em>
                    </>
                  )}
                </p>

                <textarea
                  name="commentaire"
                  className={`${styles.commentaireTextarea} ${commentaireEnErreur ? styles.commentaireTextareaErreur : ""}`}
                  placeholder={
                    commentaireRequis
                      ? "Prochaines actions prévues, date de rendez-vous..."
                      : "Quelques mots sur la situation"
                  }
                  aria-label="Commentaire sur la situation"
                  aria-invalid={commentaireEnErreur}
                  value={formik.values.commentaire}
                  onChange={formik.handleChange}
                  onBlur={(e) => {
                    if (e.target.value.trim()) trackPlausibleEvent("ml_form_commentaire_saisi");
                  }}
                />

                {commentaireEnErreur && (
                  <p className={styles.formError}>Précisez les prochaines actions prévues pour le CFA.</p>
                )}

                <div className={styles.commentaireCallout}>
                  {isStandaloneMode ? (
                    <>
                      <p className={styles.commentaireCalloutTitle}>
                        <i className="fr-icon-lightbulb-line fr-icon--sm" aria-hidden="true" />{" "}
                        <strong>Ajoutez un commentaire</strong>
                      </p>
                      <p className={styles.commentaireCalloutBody}>
                        Ajoutez un commentaire pour garder une trace de votre suivi.
                      </p>
                    </>
                  ) : commentaireRequis ? (
                    <>
                      <p className={styles.commentaireCalloutTitle}>
                        <i className="fr-icon-lightbulb-line fr-icon--sm" aria-hidden="true" />{" "}
                        <strong>Précisez les prochaines actions prévues pour le CFA</strong>
                      </p>
                      <p className={styles.commentaireCalloutBody}>
                        Ce dossier vous a été transmis par le CFA{" "}
                        <strong>{effectif.organisme?.nom || effectif.organisme?.raison_sociale || ""}</strong>
                        .
                        <br />
                        Précisez au CFA les prochaines actions prévues, comme la date du rendez-vous prévu par exemple.
                      </p>
                    </>
                  ) : (
                    <>
                      <p className={styles.commentaireCalloutTitle}>
                        <i className="fr-icon-lightbulb-line fr-icon--sm" aria-hidden="true" />{" "}
                        <strong>Ajoutez un commentaire pour le CFA</strong>
                      </p>
                      <p className={styles.commentaireCalloutBody}>
                        Ce dossier vous a été transmis par le CFA{" "}
                        <strong>{effectif.organisme?.nom || effectif.organisme?.raison_sociale || ""}</strong>
                        .
                        <br />
                        <span aria-hidden="true">{"💡 "}</span>Ajoutez un commentaire à votre saisie est un plus pour la
                        collaboration.
                      </p>
                    </>
                  )}
                </div>
              </>
            )}

          {!(showRecontacterForm && contactReussi === false && recontacterCount >= 2) && (
            <>
              {mutation.isError && <p className={styles.formError}>Une erreur est survenue. Veuillez réessayer.</p>}

              {mutation.isSuccess && <p className={styles.formSuccess}>Enregistré avec succès.</p>}

              <Button
                type="submit"
                disabled={questionsIncompletes || mutation.isPending}
                priority={formik.isValid ? "primary" : "secondary"}
                className={`${styles.dossierFormButton} ${questionsIncompletes || mutation.isPending ? styles.dossierFormButtonDisabled : ""}`}
              >
                {mutation.isPending
                  ? "Envoi en cours..."
                  : mutation.isSuccess
                    ? "Enregistré"
                    : "Valider et enregistrer"}
              </Button>
            </>
          )}
        </form>
      )}
    </div>
  );
}
