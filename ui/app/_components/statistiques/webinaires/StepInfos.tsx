"use client";

import { Button } from "@codegouvfr/react-dsfr/Button";
import { type ChangeEvent, type ReactNode, useId, useState } from "react";

import { type ChampInfos, dureeMinutes, type ErreursInfos, type InfosWebinaire, libelleDuree } from "./infos";
import { type EtatVisio, messageEchecVisio } from "./visio";
import styles from "./WebinaireTunnel.module.css";

interface StepInfosProps {
  infos: InfosWebinaire;
  titre: string;
  erreurs: ErreursInfos;
  /** Après un « Continuer » refusé : toutes les erreurs s'affichent, y compris sur les champs pas encore touchés. */
  afficherToutesLesErreurs: boolean;
  /** Jour courant à Paris : on ne peut pas choisir une date passée. */
  aujourdhui: string;
  visio: EtatVisio;
  onChangerInfos: (modifications: Partial<InfosWebinaire>) => void;
  onChangerTitre: (titre: string) => void;
  onReessayerVisio: () => void;
}

interface ChampProps {
  champ: ChampInfos;
  label: string;
  erreur?: string;
  indication?: ReactNode;
  children: (props: { id: string; className: string; "aria-describedby": string | undefined }) => ReactNode;
}

function Champ({ champ, label, erreur, indication, children }: ChampProps) {
  const base = useId();
  const id = `webinaire-${champ}`;
  const erreurId = `${base}-erreur`;
  return (
    <div className={`fr-input-group ${erreur ? "fr-input-group--error" : ""}`}>
      <label className="fr-label" htmlFor={id}>
        {label}
        {indication && <span className="fr-hint-text">{indication}</span>}
      </label>
      {children({
        id,
        className: `fr-input ${erreur ? "fr-input--error" : ""}`,
        "aria-describedby": erreur ? erreurId : undefined,
      })}
      {erreur && (
        <p id={erreurId} className="fr-error-text">
          {erreur}
        </p>
      )}
    </div>
  );
}

/** Étape 1, second écran : quand, sous quel titre et par quel lien de visioconférence. */
export function StepInfos({
  infos,
  titre,
  erreurs,
  afficherToutesLesErreurs,
  aujourdhui,
  visio,
  onChangerInfos,
  onChangerTitre,
  onReessayerVisio,
}: StepInfosProps) {
  const [touches, setTouches] = useState<ReadonlySet<ChampInfos>>(new Set());
  const toucher = (champ: ChampInfos) => setTouches((courants) => new Set(courants).add(champ));
  const erreurDe = (champ: ChampInfos) => (afficherToutesLesErreurs || touches.has(champ) ? erreurs[champ] : undefined);

  const saisie = (champ: keyof InfosWebinaire) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    onChangerInfos({ [champ]: event.target.value });

  return (
    <div className={styles.champs}>
      <div className={styles.section}>
        <div>
          <p className={styles.question}>Quand voulez-vous organiser ce webinaire</p>
          <p className={styles.aide}>Choisissez une date, une heure et une durée</p>
        </div>
        <div className={styles.champs}>
          <div className={styles.champDate}>
            <Champ champ="date" label="Le jour" erreur={erreurDe("date")}>
              {(props) => (
                <input
                  {...props}
                  type="date"
                  min={aujourdhui}
                  value={infos.date}
                  onChange={saisie("date")}
                  onBlur={() => toucher("date")}
                />
              )}
            </Champ>
          </div>
          <div className={styles.ligneHeures}>
            <Champ champ="heureDebut" label="Heure de début" erreur={erreurDe("heureDebut")}>
              {(props) => (
                <input
                  {...props}
                  type="time"
                  value={infos.heureDebut}
                  onChange={saisie("heureDebut")}
                  onBlur={() => toucher("heureDebut")}
                />
              )}
            </Champ>
            <Champ champ="heureFin" label="Heure de fin" erreur={erreurDe("heureFin")}>
              {(props) => (
                <input
                  {...props}
                  type="time"
                  value={infos.heureFin}
                  onChange={saisie("heureFin")}
                  onBlur={() => toucher("heureFin")}
                />
              )}
            </Champ>
            <div className="fr-input-group">
              <label className="fr-label" htmlFor="webinaire-duree">
                Durée
              </label>
              <input
                id="webinaire-duree"
                className={`fr-input ${styles.duree}`}
                value={libelleDuree(dureeMinutes(infos.heureDebut, infos.heureFin))}
                readOnly
                tabIndex={-1}
              />
            </div>
          </div>
        </div>
      </div>

      <div className={styles.section}>
        <p className={styles.question}>Donnez un titre à votre webinaire</p>
        <Champ champ="titre" label="Titre de votre webinaire" erreur={erreurDe("titre")}>
          {(props) => (
            <textarea
              {...props}
              rows={2}
              value={titre}
              onChange={(event) => onChangerTitre(event.target.value)}
              onBlur={() => toucher("titre")}
            />
          )}
        </Champ>
      </div>

      <div className={styles.section}>
        <p className={styles.question}>Votre lien de visioconférence</p>
        <Champ
          champ="lienVisio"
          label="Lien de la visioconférence"
          erreur={erreurDe("lienVisio")}
          indication={
            visio.statut === "pret"
              ? "Vous pouvez modifier le lien pour utiliser votre propre outil de visioconférence. Cependant vous perdrez les avantages de suivi de présence"
              : "Saisissez le lien de votre outil de visioconférence"
          }
        >
          {(props) => (
            <input
              {...props}
              type="url"
              inputMode="url"
              autoComplete="off"
              placeholder={visio.statut === "en_cours" ? "Création de votre lien Visio en cours…" : undefined}
              aria-busy={visio.statut === "en_cours"}
              value={infos.lienVisio}
              onChange={saisie("lienVisio")}
              onBlur={() => toucher("lienVisio")}
            />
          )}
        </Champ>
        {visio.statut === "pret" && (
          <p className="fr-message fr-message--info">
            <span>
              <strong>Pourquoi utiliser le lien visio numérique ? </strong>
              Visio numérique est l&apos;outil de visioconférence des agents de l&apos;État. En passant par Visio, vous
              pourrez suivre la présence des invités à chacun de vos webinaires.
            </span>
          </p>
        )}
        {messageEchecVisio(visio) && (
          <>
            <p className="fr-message fr-message--warning">{messageEchecVisio(visio)}</p>
            {visio.statut === "indisponible" && (
              <Button
                priority="tertiary no outline"
                size="small"
                onClick={onReessayerVisio}
                className={styles.reessayer}
              >
                Réessayer de créer le lien Visio
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
