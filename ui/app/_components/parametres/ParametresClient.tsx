"use client";

import Alert from "@codegouvfr/react-dsfr/Alert";
import Button from "@codegouvfr/react-dsfr/Button";
import Card from "@codegouvfr/react-dsfr/Card";
import Checkbox from "@codegouvfr/react-dsfr/Checkbox";
import { createModal } from "@codegouvfr/react-dsfr/Modal";
import { Select } from "@codegouvfr/react-dsfr/Select";
import Table from "@codegouvfr/react-dsfr/Table";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";

import { DsfrLink } from "@/app/_components/link/DsfrLink";
import { PageHeader } from "@/app/_components/page-header/PageHeader";
import { ContentSkeleton, PageWithSidebarSkeleton } from "@/app/_components/suspense/LoadingSkeletons";
import { SuspenseWrapper } from "@/app/_components/suspense/SuspenseWrapper";
import { formatDate } from "@/app/_utils/date.utils";
import { CONTACT_ADDRESS } from "@/common/constants/product";
import { _delete, _post, _put } from "@/common/httpClient";
import { Organisme } from "@/common/internal/Organisme";
import { formatDateDayMonthYear } from "@/common/utils/dateUtils";
import { useOrganisationOrganisme } from "@/hooks/organismes";
import { Erp, useErp } from "@/hooks/useErp";

import { CleEchangeGeneree } from "./CleEchangeGeneree";
import styles from "./parametres.module.scss";

const regenerationModal = createModal({
  id: "regeneration-cle-echange",
  isOpenedByDefault: false,
});

const desiredOrder = [
  "ymag",
  "gesti",
  "scform",
  "fcamanager",
  "aimaira",
  "cactus",
  "myclic",
  "gescicca",
  "formasup",
  "formasup-hdf",
  "charlemagne",
  "ammon",
  "ofa-link",
  "filiz",
  "hyperplanning",
];

interface ParametresClientProps {
  /** Cible du lien « Mes effectifs » (branche ERP configuré). */
  effectifsHref: string;
  /** URL vers laquelle nettoyer le `?erpV3=` une fois capturé. */
  erpV3CleanupHref: string;
}

/**
 * Composant à plusieurs états selon stepConfigurationERP.
 */
export default function ParametresClient({ effectifsHref, erpV3CleanupHref }: ParametresClientProps) {
  const router = useRouter();
  const [stepConfigurationERP, setStepConfigurationERP] = useState<"none" | "choix_erp" | "unsupported_erp" | "v3">(
    "none"
  );
  const [selectedERPId, setSelectedERPId] = useState("");
  const [unsupportedERPName, setUnsupportedERPName] = useState("");
  const [keyCopied, setKeyCopied] = useState(false);

  const { erps, erpsById } = useErp();

  const { organisme, refetch: refetchOrganisme } = useOrganisationOrganisme();

  const {
    mutate: generateApiKey,
    data: generatedApiKey,
    isPending: isGeneratingApiKey,
    isError: hasGenerationError,
    reset: forgetGeneratedApiKey,
  } = useMutation({
    mutationFn: async () => {
      const { apiKey } = await _post<unknown, { apiKey: string }>(`/api/v1/organismes/${organisme?._id}/api-key`);
      return apiKey;
    },
    onMutate: () => setKeyCopied(false),
    onSuccess: () => {
      refetchOrganisme();
    },
  });

  const erpV3 =
    typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("erpV3")?.toLowerCase() : null;

  // redirige vers la finalisation API v3 si le paramètre est présent (= on vient de connexion-api)
  useEffect(() => {
    if (!erpV3) {
      return;
    }
    setSelectedERPId(erpV3);
    setStepConfigurationERP("v3");
    router.replace(erpV3CleanupHref); // nettoie le ?erpV3 de l'URL
  }, []);

  if (!organisme) {
    return <ContentSkeleton />;
  }

  const generationError = hasGenerationError && (
    <Alert
      severity="error"
      small
      description={
        <>
          La clé d&apos;échange n&apos;a pas pu être générée. Réessayez ou{" "}
          <a href={`mailto:${CONTACT_ADDRESS}?subject=Erreur de génération de la clé d'échange`}>
            contactez le support
          </a>
          .
        </>
      }
      className="fr-mt-2w fr-mb-2w"
    />
  );

  const title = "Paramétrage de votre moyen de transmission";
  return (
    <div>
      <SuspenseWrapper fallback={<PageWithSidebarSkeleton />}>
        <PageHeader title={title} />

        <regenerationModal.Component
          title="Régénérer la clé d'échange"
          buttons={[
            { children: "Annuler", priority: "secondary" },
            { children: "Régénérer la clé", onClick: () => generateApiKey() },
          ]}
        >
          <p>
            La clé actuelle cessera immédiatement de fonctionner. Votre ERP ne transmettra plus vos effectifs tant que
            vous n&apos;y aurez pas installé la nouvelle clé.
          </p>
        </regenerationModal.Component>

        {stepConfigurationERP === "none" &&
          (organisme.mode_de_transmission ? (
            <>
              <div className={`fr-grid-row fr-grid-row--gutters fr-mb-3w fr-mt-3w fr-p-3w ${styles.transmissionBlock}`}>
                <div className="fr-col-12 fr-col-md-8">
                  {organisme.mode_de_transmission === "API" ? (
                    <>
                      <h2 className="fr-h4">
                        Votre moyen de transmission est paramétré avec{" "}
                        {organisme.erps?.map((erpId) => erpsById[erpId]?.name).join(", ")}.
                      </h2>
                      {organisme.mode_de_transmission_configuration_date && (
                        <p>
                          (configuré le {formatDate(organisme.mode_de_transmission_configuration_date)} par{" "}
                          {organisme.mode_de_transmission_configuration_author_fullname})
                        </p>
                      )}
                      {generatedApiKey ? (
                        <CleEchangeGeneree
                          apiKey={generatedApiKey}
                          copied={keyCopied}
                          onCopied={() => setKeyCopied(true)}
                        />
                      ) : organisme.api_key_revoked_at ? (
                        <Alert
                          severity="warning"
                          className="fr-mt-2w fr-mb-2w"
                          title="Votre clé d'échange a expiré"
                          description={
                            <>
                              <p>
                                Votre clé d&apos;échange a été désactivée le {formatDate(organisme.api_key_revoked_at)}{" "}
                                faute de transmission depuis plus de 12 mois. Vos effectifs ne sont plus transmis au
                                tableau de bord.
                              </p>
                              <p className="fr-mt-1w">
                                Générez une nouvelle clé, puis installez-la dans votre ERP pour reprendre les
                                transmissions.
                              </p>
                              <Button
                                className="fr-mt-2w"
                                disabled={isGeneratingApiKey}
                                onClick={() => generateApiKey()}
                              >
                                Générer une nouvelle clé d&apos;échange
                              </Button>
                            </>
                          }
                        />
                      ) : (
                        organisme.api_key_last4 && (
                          <div className="fr-mb-3w">
                            <p className="fr-mb-1w">
                              Votre clé d&apos;échange se termine par <strong>{organisme.api_key_last4}</strong>. Si
                              vous ne l&apos;avez plus, vous pouvez la régénérer.
                            </p>
                            <Button
                              priority="secondary"
                              size="small"
                              disabled={isGeneratingApiKey}
                              onClick={() => regenerationModal.open()}
                            >
                              Régénérer la clé
                            </Button>
                          </div>
                        )
                      )}
                      {generationError}
                      <DsfrLink href={effectifsHref} className="fr-mt-2w">
                        Mes effectifs
                      </DsfrLink>
                    </>
                  ) : organisme.erp_unsupported ? (
                    <>
                      <h2 className="fr-h4">Votre moyen de transmission est {organisme.erp_unsupported}.</h2>
                      {organisme.mode_de_transmission_configuration_date && (
                        <p>
                          (configuré le {formatDate(organisme.mode_de_transmission_configuration_date)} par{" "}
                          {organisme.mode_de_transmission_configuration_author_fullname})
                        </p>
                      )}
                      <p className="fr-mt-2w">
                        Actuellement, cet ERP n&apos;est pas encore interfaçé avec le tableau de bord. Nous vous
                        tiendrons informé dès que ce sera le cas.
                      </p>
                      <p className="fr-text--bold">En attendant, veuillez téléverser manuellement vos effectifs.</p>
                      <DsfrLink href="/effectifs/televersement" className="fr-mt-2w">
                        Téléverser les effectifs
                      </DsfrLink>
                    </>
                  ) : (
                    <>
                      <h2 className="fr-h4">Votre établissement n&apos;utilise pas d&apos;ERP.</h2>
                      {organisme.mode_de_transmission_configuration_date && (
                        <p>
                          (configuré le {formatDate(organisme.mode_de_transmission_configuration_date)} par{" "}
                          {organisme.mode_de_transmission_configuration_author_fullname})
                        </p>
                      )}
                      <p className="fr-mt-2w">Cliquez ci-dessous pour transmettre manuellement vos effectifs.</p>
                      <DsfrLink href="/effectifs/televersement" className="fr-mt-2w">
                        Téléverser les effectifs
                      </DsfrLink>
                    </>
                  )}
                </div>

                <div className="fr-col-12 fr-col-md-4">
                  <img src="/images/parametres-choix-transmission.svg" alt="" className="fr-responsive-img" />
                </div>
              </div>

              <Button
                onClick={async () => {
                  await _delete(`/api/v1/organismes/${organisme._id}/configure-erp`);
                  await refetchOrganisme();
                }}
                className="fr-mt-3w"
              >
                Réinitialiser ma configuration
              </Button>
            </>
          ) : (
            <>
              <div className="fr-grid-row fr-grid-row--gutters fr-mt-3w">
                <div className="fr-col-12 fr-col-md-6">
                  <Card
                    border
                    title="Vous avez un ERP ?"
                    desc="Liez votre ou vos ERP au tableau de bord"
                    footer={
                      <Button
                        onClick={() => {
                          setStepConfigurationERP("choix_erp");
                        }}
                      >
                        Choisir cette méthode
                      </Button>
                    }
                  />
                </div>

                <div className="fr-col-12 fr-col-md-6">
                  <Card
                    border
                    title="Vous n'avez pas d'ERP ?"
                    desc="Importez vos effectifs avec un fichier Excel"
                    footer={
                      <Button
                        onClick={async () => {
                          await _put(`/api/v1/organismes/${organisme._id}/configure-erp`, {
                            mode_de_transmission: "MANUEL",
                          });
                          await refetchOrganisme();
                        }}
                      >
                        Choisir cette méthode
                      </Button>
                    }
                  />
                </div>
              </div>

              <Alert
                severity="info"
                title=""
                description="Un outil de gestion / ERP (Enterprise Ressource Planning ou PGI pour Progiciel de Gestion Intégré) est une solution logicielle permettant d'unifier le système d'information d'une entreprise autour d'une base de données unique."
                className="fr-mt-3w"
              />
            </>
          ))}

        {stepConfigurationERP === "choix_erp" && (
          <div className="fr-mt-3w">
            <div className="fr-mb-3w">
              <Select
                label="Sélectionnez votre ERP ou outil de gestion utilisé"
                nativeSelectProps={{
                  onChange: (e) => setSelectedERPId(e.target.value),
                  required: true,
                }}
              >
                <option value="" disabled selected>
                  ERP...
                </option>
                {(erps ?? [])
                  .filter(({ disabled }) => !disabled)
                  .sort((a, b) => {
                    const indexA = desiredOrder.indexOf(a.unique_id);
                    const indexB = desiredOrder.indexOf(b.unique_id);
                    return indexA - indexB;
                  })
                  .map((erp) => (
                    <option value={erp.unique_id} key={erp.unique_id}>
                      {erp.name}
                    </option>
                  ))}

                <option value="other" key="other">
                  J&apos;utilise un autre ERP
                </option>
              </Select>
            </div>

            <div className="fr-btns-group fr-btns-group--inline-md">
              <Button
                priority="secondary"
                onClick={() => {
                  setStepConfigurationERP("none");
                  setSelectedERPId("");
                }}
              >
                Revenir en arrière
              </Button>

              <Button
                disabled={!selectedERPId}
                onClick={() => {
                  setStepConfigurationERP(erpsById[selectedERPId]?.apiV3 ? "v3" : "unsupported_erp");
                }}
              >
                Confirmer
              </Button>
            </div>
          </div>
        )}

        {stepConfigurationERP === "unsupported_erp" && (
          <div className="fr-mt-3w">
            <Alert severity="success" title="Votre établissement utilise un autre ERP." className="fr-mb-3w" />

            <div className="fr-mb-3w">
              <label className="fr-label" htmlFor="erp_name">
                Veuillez indiquer le nom de votre ERP :<span className="fr-hint-text">Champ obligatoire</span>
              </label>
              <input
                className="fr-input"
                type="text"
                id="erp_name"
                name="erp_name"
                placeholder="Nom de l'ERP..."
                required
                onChange={(e) => setUnsupportedERPName(e.target.value)}
              />
            </div>

            <div className="fr-btns-group fr-btns-group--inline-md">
              <Button
                priority="secondary"
                onClick={() => {
                  setStepConfigurationERP("choix_erp");
                  setSelectedERPId("");
                }}
              >
                Revenir en arrière
              </Button>

              <Button
                disabled={unsupportedERPName.length === 0}
                onClick={async () => {
                  await _put(`/api/v1/organismes/${organisme._id}/configure-erp`, {
                    mode_de_transmission: "MANUEL",
                    erp_unsupported: unsupportedERPName,
                  });
                  await refetchOrganisme();
                  setStepConfigurationERP("none");
                  setSelectedERPId("");
                  setUnsupportedERPName("");
                }}
              >
                Valider
              </Button>
            </div>
          </div>
        )}

        {stepConfigurationERP === "v3" && (
          <ConfigurationERPV3
            erpsById={erpsById}
            organisme={organisme}
            erpId={selectedERPId}
            generatedApiKey={generatedApiKey}
            keyCopied={keyCopied}
            isGeneratingApiKey={isGeneratingApiKey}
            generationError={generationError}
            onGenerateKey={() => generateApiKey()}
            onRegenerateKey={() => regenerationModal.open()}
            onKeyCopied={() => setKeyCopied(true)}
            onConfigurationMismatch={async () => {
              setStepConfigurationERP("none");
              setSelectedERPId("");
            }}
            onBack={() => {
              setStepConfigurationERP("choix_erp");
              setSelectedERPId("");
            }}
            onSubmit={async () => {
              await _put(`/api/v1/organismes/${organisme._id}/configure-erp`, {
                mode_de_transmission: "API",
                erps: [selectedERPId],
              });
              await refetchOrganisme();
              forgetGeneratedApiKey();
              setStepConfigurationERP("none");
              setSelectedERPId("");
            }}
          />
        )}
      </SuspenseWrapper>
    </div>
  );
}

interface ConfigurationERPV3Props {
  erpId: string;
  organisme: Organisme;
  generatedApiKey?: string;
  keyCopied: boolean;
  isGeneratingApiKey: boolean;
  generationError: ReactNode;
  onGenerateKey: () => void;
  onRegenerateKey: () => void;
  onKeyCopied: () => void;
  onConfigurationMismatch: () => void;
  onBack: () => void;
  onSubmit: () => void;
  erpsById: Record<string, Erp>;
}
function ConfigurationERPV3(props: ConfigurationERPV3Props) {
  const erp = props.erpsById[props.erpId];
  const verified = !!props.organisme.api_siret && !!props.organisme.api_uai;
  const hasExistingKey = !!props.organisme.api_key_last4 && !props.generatedApiKey;
  const readyForERP = hasExistingKey || props.keyCopied;

  if (!erp) {
    return (
      <Alert
        severity="warning"
        title={`L'ERP ${props.erpId} n'est pas pris en charge.`}
        description={
          <>
            Veuillez{" "}
            <a
              href={`mailto:${CONTACT_ADDRESS}?subject=ERP non pris en charge "${props.erpId}" détecté lors du paramétrage`}
            >
              contacter le support
            </a>
            .
          </>
        }
      />
    );
  }

  return (
    <div className="fr-mt-3w">
      <Alert severity="success" title={`Votre établissement utilise ${erp.name}.`} className="fr-mb-3w" />

      {verified ? (
        <>
          <h2 className="fr-h4 fr-mb-3w">Finalisez l&apos;opération de paramétrage pour transmettre vos effectifs.</h2>
          <div className="fr-mb-3w">
            <Checkbox
              options={[
                {
                  label: "Vous avez correctement installé la nouvelle clé d'échange sur votre ERP",
                  nativeInputProps: {
                    defaultChecked: true,
                    disabled: true,
                  },
                },
              ]}
            />
          </div>
          <div className="fr-mb-3w">
            <p className="fr-mb-2w">
              Confirmez que l&apos;UAI et le SIRET indiqués ci-dessous correspondent à votre établissement :
            </p>
            <Table
              caption=""
              headers={["Organisme de formation", "SIRET", "UAI", "Interfaçage"]}
              data={[
                [
                  props.organisme.enseigne ?? props.organisme.raison_sociale ?? "Organisme inconnu",
                  props.organisme.api_siret,
                  props.organisme.api_uai,
                  props.organisme.api_configuration_date
                    ? formatDateDayMonthYear(props.organisme.api_configuration_date)
                    : "Non configuré",
                ],
              ]}
            />
          </div>
          <div className="fr-btns-group fr-btns-group--inline-md fr-btns-group--right">
            <Button priority="secondary" onClick={props.onConfigurationMismatch}>
              <a
                href={`mailto:${CONTACT_ADDRESS}?subject=Mauvaise configuration paramétrage ERP - API`}
                className="fr-link"
              >
                Je ne confirme pas
              </a>
            </Button>
            <Button onClick={props.onSubmit}>Je confirme</Button>
          </div>
        </>
      ) : (
        <>
          <h2 className="fr-h4 fr-mb-3w">Démarrer l&apos;interfaçage avec {erp.name}.</h2>

          <Alert
            severity="warning"
            title="Comment générer votre clé d'échange"
            description={
              <ol className="fr-mt-2w">
                <StepItem active={!hasExistingKey && !props.generatedApiKey}>
                  Générer la clé en cliquant sur le bouton ci-dessous
                </StepItem>
                <StepItem active={!!props.generatedApiKey && !props.keyCopied}>Copier la clé</StepItem>
                <StepItem active={readyForERP}>Retourner dans votre compte ERP pour la coller</StepItem>
                <StepItem active={readyForERP}>
                  Finaliser en confirmant l&apos;UAI et SIRET de votre établissement
                </StepItem>
              </ol>
            }
            className="fr-mb-3w"
          />

          {props.generatedApiKey && (
            <CleEchangeGeneree apiKey={props.generatedApiKey} copied={props.keyCopied} onCopied={props.onKeyCopied} />
          )}

          {hasExistingKey && (
            <Alert
              severity="info"
              title="Une clé d'échange existe déjà"
              description={
                <>
                  Elle se termine par <strong>{props.organisme.api_key_last4}</strong>. Si elle est installée dans votre
                  ERP, ne la régénérez pas et poursuivez depuis votre compte ERP. Si vous ne l&apos;avez plus,
                  régénérez-la.
                </>
              }
              className="fr-mb-3w"
            />
          )}

          {props.generationError}

          <div className="fr-btns-group fr-btns-group--inline-md">
            <Button priority="secondary" onClick={props.onBack}>
              Revenir en arrière
            </Button>

            {hasExistingKey && (
              <Button priority="secondary" disabled={props.isGeneratingApiKey} onClick={props.onRegenerateKey}>
                Régénérer la clé
              </Button>
            )}

            {!hasExistingKey && !props.generatedApiKey && (
              <Button disabled={props.isGeneratingApiKey} onClick={props.onGenerateKey}>
                Générer la clé d&apos;échange
              </Button>
            )}
          </div>

          {erp.helpFilePath && (
            <Card
              border
              title={`Tutoriel pour ${erp.name}`}
              desc="Une fois votre clé générée et copiée, veuillez la coller dans votre compte ERP. Ci-dessous, voyez comment procéder."
              footer={
                <DsfrLink href={erp.helpFilePath} external>
                  Lire le tutoriel
                </DsfrLink>
              }
              className="fr-mt-3w"
              size="small"
            />
          )}
        </>
      )}
    </div>
  );
}

interface StepItemProps {
  children: ReactNode;
  active?: boolean;
}

function StepItem({ children, active = false }: StepItemProps) {
  if (active) {
    return <li className={`fr-text--bold ${styles.pucePartage}`}>{children}</li>;
  }
  return <li className="fr-pl-3w">{children}</li>;
}
