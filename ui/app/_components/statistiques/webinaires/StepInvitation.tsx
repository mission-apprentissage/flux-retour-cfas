"use client";

import { type ChangeEvent, useState } from "react";
import { WEBINAIRE_CONTACT_EQUIPE } from "shared/constants/webinaires";

import { useDestinatairesWebinaire } from "../hooks/useStatsQueries";

import { Champ } from "./Champ";
import type { InfosWebinaire } from "./infos";
import { adressePreinscription, type ChampInvitation, type ErreursInvitation, libelleCreneau } from "./invitation";
import styles from "./StepInvitation.module.css";
import tunnel from "./WebinaireTunnel.module.css";

interface StepInvitationProps {
  objet: string;
  message: string;
  erreurs: ErreursInvitation;
  /** Après un « Passer à la vérification » refusé : toutes les erreurs s'affichent. */
  afficherToutesLesErreurs: boolean;
  infos: InfosWebinaire;
  /** CFA retenus à l'étape précédente. */
  cfaIds: ReadonlySet<string>;
  onChangerObjet: (objet: string) => void;
  onChangerMessage: (message: string) => void;
}

const pluriel = (nombre: number, singulier: string, plurielTexte: string) =>
  `${nombre.toLocaleString("fr-FR")} ${nombre > 1 ? plurielTexte : singulier}`;

function Destinataires({ cfaIds }: { cfaIds: ReadonlySet<string> }) {
  const { data, isLoading, isError } = useDestinatairesWebinaire(cfaIds);

  if (isLoading) return <p className={styles.destinataires}>Calcul du nombre de destinataires…</p>;
  if (isError || !data) {
    return (
      <p className={styles.destinataires}>
        Le nombre de destinataires n&apos;a pas pu être calculé. Vous pouvez poursuivre : les CFA retenus ne changent
        pas.
      </p>
    );
  }
  if (data.destinataires === 0) {
    return <p className={styles.destinataires}>Aucun contact administrateur n&apos;est identifié pour ces CFA.</p>;
  }
  return (
    <p className={styles.destinataires}>
      Votre invitation sera envoyée à <strong>{pluriel(data.destinataires, "contact", "contacts")}</strong>{" "}
      administrateur{data.destinataires > 1 ? "s" : ""} de {pluriel(data.cfa, "CFA", "CFA")}.
    </p>
  );
}

/** Étape 3 : l'objet et le message de l'invitation, que l'organisateur peut modifier ; le reste y est ajouté tel quel. */
export function StepInvitation({
  objet,
  message,
  erreurs,
  afficherToutesLesErreurs,
  infos,
  cfaIds,
  onChangerObjet,
  onChangerMessage,
}: StepInvitationProps) {
  const [touches, setTouches] = useState<ReadonlySet<ChampInvitation>>(new Set());
  const toucher = (champ: ChampInvitation) => setTouches((courants) => new Set(courants).add(champ));
  const erreurDe = (champ: ChampInvitation) =>
    afficherToutesLesErreurs || touches.has(champ) ? erreurs[champ] : undefined;
  // Le tunnel ne s'affiche que dans le navigateur : la page de préinscription est celle du domaine courant.
  const preinscription = adressePreinscription(window.location.origin);
  const lienVisio = infos.lienVisio.trim();

  return (
    <div className={tunnel.champs}>
      <div>
        <p className={tunnel.question}>Voici notre proposition d&apos;invitation</p>
        <p className={tunnel.aide}>Vous pouvez modifier le contenu de l&apos;invitation</p>
      </div>

      <Champ champ="objet" label="Objet" erreur={erreurDe("objet")}>
        {(props) => (
          <input
            {...props}
            type="text"
            autoComplete="off"
            value={objet}
            onChange={(event: ChangeEvent<HTMLInputElement>) => onChangerObjet(event.target.value)}
            onBlur={() => toucher("objet")}
          />
        )}
      </Champ>

      <Champ champ="message" label="Message" erreur={erreurDe("message")}>
        {(props) => (
          <textarea
            {...props}
            rows={14}
            value={message}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onChangerMessage(event.target.value)}
            onBlur={() => toucher("message")}
          />
        )}
      </Champ>

      <section aria-labelledby="invitation-ajoute" className={styles.ajoute}>
        <h2 id="invitation-ajoute" className={styles.ajouteTitre}>
          Ajouté automatiquement à votre invitation
        </h2>
        <p className={tunnel.aide}>Ces informations ne sont pas modifiables ici.</p>
        <dl className={styles.liste}>
          <div className={styles.ligne}>
            <dt>Date et horaires</dt>
            <dd>{libelleCreneau(infos)}</dd>
          </div>
          <div className={styles.ligne}>
            <dt>Lien de la visioconférence</dt>
            <dd>
              {lienVisio.startsWith("https://") ? (
                <a href={lienVisio} target="_blank" rel="noopener noreferrer">
                  {lienVisio}
                </a>
              ) : (
                lienVisio
              )}
            </dd>
          </div>
          <div className={styles.ligne}>
            <dt>Lien de préinscription</dt>
            <dd>
              <a href={preinscription} target="_blank" rel="noopener noreferrer">
                {preinscription}
              </a>
            </dd>
          </div>
          <div className={styles.ligne}>
            <dt>Contact de l&apos;équipe du Tableau de bord</dt>
            <dd>
              <a href={`mailto:${WEBINAIRE_CONTACT_EQUIPE}`}>{WEBINAIRE_CONTACT_EQUIPE}</a>
            </dd>
          </div>
        </dl>
      </section>

      <Destinataires cfaIds={cfaIds} />
    </div>
  );
}
