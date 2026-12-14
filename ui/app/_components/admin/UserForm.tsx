import { Alert } from "@codegouvfr/react-dsfr/Alert";
import { Badge } from "@codegouvfr/react-dsfr/Badge";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { Input } from "@codegouvfr/react-dsfr/Input";
import { createModal } from "@codegouvfr/react-dsfr/Modal";
import { RadioButtons } from "@codegouvfr/react-dsfr/RadioButtons";
import { useFormik } from "formik";
import React, { useState } from "react";
import { toFormikValidationSchema } from "zod-formik-adapter";

import { USER_STATUS_LABELS } from "@/common/constants/usersConstants";
import { _delete, _put, _post } from "@/common/httpClient";
import { getApiErrorMessage, getServerErrorMessage } from "@/common/rateLimit";
import { estRessourceIntrouvable, reportError } from "@/common/reportError";
import { UserNormalized } from "@/modules/admin/users/models/users";

import userSchema from "../../../modules/admin/userSchema";

import styles from "./UserForm.module.css";

const deleteUserModal = createModal({
  id: "admin-user-delete",
  isOpenedByDefault: false,
});

interface UserFormResult {
  ok?: boolean;
  error?: string;
  _id?: string;
}

const UserForm = ({
  user,
  onCreate,
  onDelete,
  onUpdate,
}: {
  user: UserNormalized | null;
  onCreate?: (user: { _id: string }) => void;
  onDelete?: () => void;
  onUpdate?: () => void;
}) => {
  const [alert, setAlert] = useState<{
    message: string;
    severity: "success" | "error" | "warning" | "info";
    description?: string;
  } | null>(null);
  const { values, errors, touched, dirty, handleSubmit, handleChange, resetForm } = useFormik({
    validationSchema: toFormikValidationSchema(userSchema()),
    initialValues: {
      civility: user?.civility,
      nom: user?.nom || "",
      prenom: user?.prenom || "",
      email: user?.email || "",
      fonction: user?.fonction || "",
      telephone: user?.telephone || "",
    },
    onSubmit: async ({ civility, nom, prenom, email, fonction, telephone }, { setSubmitting }) => {
      let result: UserFormResult | undefined;

      try {
        if (user) {
          const body = {
            civility,
            prenom,
            nom,
            email,
            fonction,
            telephone,
          };
          result = await _put<UserFormResult>(`/api/v1/admin/users/${user._id}`, body).catch((err) => {
            if (err.statusCode === 409) {
              return { error: "Cet email est déjà utilisé par un autre utilisateur" };
            }
            throw err;
          });
          if (result?.ok) {
            setAlert({
              message: "Utilisateur mis à jour",
              severity: "success",
            });
            resetForm({
              values: body,
            });
          } else if (result?.error) {
            setAlert({
              message: result.error,
              severity: "error",
            });
          } else {
            setAlert({
              message: "Erreur lors de la mise à jour de l'utilisateur.",
              severity: "error",
              description: "Merci de réessayer plus tard",
            });
          }
        } else {
          const body = {
            civility,
            prenom,
            nom,
            email,
            fonction,
            telephone,
          };
          result = await _post<unknown, UserFormResult>("/api/v1/admin/users", body).catch((err) => {
            if (err.statusCode === 409) {
              return { error: "Cet utilisateur existe déjà" };
            }
          });
          if (result?._id) {
            setAlert({
              message: "Utilisateur créé",
              severity: "success",
            });
            resetForm();
            onCreate?.({ _id: result._id });
          } else if (result?.error) {
            setAlert({
              message: result.error,
              severity: "error",
            });
          } else {
            setAlert({
              message: "Erreur lors de la création de l'utilisateur.",
              severity: "error",
              description: "Merci de réessayer plus tard",
            });
          }
        }
      } catch (e) {
        // Un 404 signifie que l'utilisateur a été supprimé entre-temps : le message suffit.
        if (!estRessourceIntrouvable(e)) {
          reportError(e, { action: "enregistrement-utilisateur" });
        }
        setAlert({
          message: getApiErrorMessage(e, "Une erreur est survenue"),
          severity: "error",
        });
      }
      setSubmitting(false);
    },
  });

  const performDelete = async () => {
    if (!user) return;
    const result = await _delete<{ ok?: boolean }>(`/api/v1/admin/users/${user._id}`);
    if (result?.ok) {
      setAlert({
        message: "Utilisateur supprimé",
        severity: "success",
      });
    } else {
      setAlert({
        message: "Erreur lors de la suppression de l'utilisateur.",
        severity: "error",
        description: " Merci de réessayer plus tard",
      });
    }

    return onDelete?.();
  };

  const confirmUserAccess = async (validate: boolean) => {
    if (!user) return;
    if (
      !confirm(
        `Voulez-vous vraiment ${validate ? "valider" : "rejeter"} l'accès de cet utilisateur sur l'organisation ${
          user.organisation.label
        }? ?`
      )
    ) {
      return;
    }
    try {
      await _put(`/api/v1/admin/users/${user._id}/${validate ? "validate" : "reject"}`);
      setAlert({
        message: `L'utilisateur a été ${validate ? "validé" : "rejeté"}.`,
        severity: "success",
      });
      validate ? onUpdate?.() : onDelete?.();
    } catch (e) {
      reportError(e, { action: "validation-acces" });
      setAlert({
        message: getServerErrorMessage(e, "Erreur lors de la validation de l'accès."),
        severity: "error",
      });
    }
  };

  const resendConfirmationEmail = async () => {
    if (!user) return;
    try {
      await _post(`/api/v1/admin/users/${user._id}/resend-confirmation-email`);
      setAlert({
        message: "L'email de confirmation a été renvoyé.",
        severity: "success",
      });
    } catch (e) {
      reportError(e, { action: "renvoi-email-confirmation" });
      setAlert({
        message: getServerErrorMessage(e, "Erreur lors de l'envoi de l'email."),
        severity: "error",
      });
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      {alert && (
        <Alert
          severity={alert.severity}
          title={alert.message}
          description={alert.description}
          closable
          onClose={() => setAlert(null)}
          classes={{
            root: "fr-mb-3w",
          }}
        />
      )}
      <div className={styles.sections}>
        <div className="fr-grid-row fr-grid-row--gutters">
          <div className="fr-col-6">
            <Input
              label="Nom"
              nativeInputProps={{
                type: "text",
                id: "nom",
                name: "nom",
                value: values.nom,
                onChange: handleChange,
              }}
              state={errors.nom && touched.nom ? "error" : "default"}
              stateRelatedMessage={errors.nom && touched.nom ? (errors.nom as string) : undefined}
            />
          </div>
          <div className="fr-col-6">
            <Input
              label="Prénom"
              nativeInputProps={{
                type: "text",
                id: "prenom",
                name: "prenom",
                value: values.prenom,
                onChange: handleChange,
              }}
              state={errors.prenom && touched.prenom ? "error" : "default"}
              stateRelatedMessage={errors.prenom && touched.prenom ? (errors.prenom as string) : undefined}
            />
          </div>
          <div className="fr-col-6">
            <RadioButtons
              legend="Civilité"
              name="civility"
              orientation="horizontal"
              options={[
                {
                  label: "Monsieur",
                  nativeInputProps: {
                    value: "Monsieur",
                    checked: values.civility === "Monsieur",
                    onChange: handleChange,
                  },
                },
                {
                  label: "Madame",
                  nativeInputProps: {
                    value: "Madame",
                    checked: values.civility === "Madame",
                    onChange: handleChange,
                  },
                },
              ]}
              state={errors.civility && touched.civility ? "error" : "default"}
              stateRelatedMessage={errors.civility && touched.civility ? (errors.civility as string) : undefined}
            />
          </div>
          <div className="fr-col-6">
            <Input
              label="Email"
              nativeInputProps={{
                type: "email",
                id: "email",
                name: "email",
                value: values.email,
                onChange: handleChange,
              }}
              state={errors.email && touched.email ? "error" : "default"}
              stateRelatedMessage={errors.email && touched.email ? (errors.email as string) : undefined}
            />
          </div>
          <div className="fr-col-6">
            <Input
              label="Fonction"
              nativeInputProps={{
                type: "text",
                id: "fonction",
                name: "fonction",
                value: values.fonction,
                onChange: handleChange,
              }}
              state={errors.fonction && touched.fonction ? "error" : "default"}
              stateRelatedMessage={errors.fonction && touched.fonction ? (errors.fonction as string) : undefined}
            />
          </div>
          <div className="fr-col-6">
            <Input
              label="Téléphone"
              nativeInputProps={{
                type: "tel",
                id: "telephone",
                name: "telephone",
                value: values.telephone,
                onChange: handleChange,
              }}
              state={errors.telephone && touched.telephone ? "error" : "default"}
              stateRelatedMessage={errors.telephone && touched.telephone ? (errors.telephone as string) : undefined}
            />
          </div>
        </div>

        {user && (
          <>
            <div className={styles.statusRow}>
              <p className={styles.statusLabel}>Statut du compte</p>
              <Badge severity="info">
                {USER_STATUS_LABELS[user.account_status as keyof typeof USER_STATUS_LABELS] || user.account_status}
              </Badge>

              {user.account_status === "PENDING_EMAIL_VALIDATION" && (
                <div className={styles.statusAction}>
                  <Button priority="primary" onClick={() => resendConfirmationEmail()}>
                    Renvoyer l&apos;email de confirmation
                  </Button>
                </div>
              )}
            </div>

            <div className={styles.statusRow}>
              <p className={styles.statusLabel}>Type de compte</p>
              <Badge severity="new">{user.organisation.label}</Badge>

              {user.account_status !== "CONFIRMED" && (
                <div className={styles.statusActions}>
                  <Button priority="primary" onClick={() => confirmUserAccess(true)}>
                    Confirmer
                  </Button>
                  <Button priority="secondary" onClick={() => confirmUserAccess(false)}>
                    Rejeter
                  </Button>
                </div>
              )}
            </div>
          </>
        )}

        {user ? (
          <div className={styles.footer}>
            <div className={styles.footerActions}>
              <Button type="submit" priority="primary" disabled={!dirty}>
                Enregistrer
              </Button>
              <Button type="button" priority="secondary" onClick={() => deleteUserModal.open()}>
                Supprimer l&apos;utilisateur
              </Button>
            </div>
            <deleteUserModal.Component
              title="Supprimer l'utilisateur"
              buttons={[
                {
                  children: "Annuler",
                  doClosesModal: true,
                  priority: "secondary",
                },
                {
                  children: "Supprimer définitivement",
                  doClosesModal: true,
                  priority: "primary",
                  onClick: performDelete,
                },
              ]}
            >
              <p>
                Vous allez supprimer le compte de{" "}
                <strong>
                  {user.prenom} {user.nom}
                </strong>{" "}
                ({user.email}). Cette action est irréversible.
              </p>
            </deleteUserModal.Component>
          </div>
        ) : (
          <Button type="submit" priority="primary">
            Créer l&apos;utilisateur
          </Button>
        )}
      </div>
    </form>
  );
};

export default UserForm;
