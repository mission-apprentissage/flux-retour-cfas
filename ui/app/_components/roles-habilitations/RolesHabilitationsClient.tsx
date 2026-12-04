"use client";

import { Alert } from "@codegouvfr/react-dsfr/Alert";
import { Badge } from "@codegouvfr/react-dsfr/Badge";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { createModal } from "@codegouvfr/react-dsfr/Modal";
import { useQuery } from "@tanstack/react-query";
// eslint-disable-next-line import/no-duplicates
import { format, formatDistanceToNow } from "date-fns";
// eslint-disable-next-line import/no-duplicates
import { fr as frLocale } from "date-fns/locale";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { organisationAvecAdministrateurs } from "shared";

import { SearchField } from "@/app/_components/common/SearchField";
import { PageHeader } from "@/app/_components/page-header/PageHeader";
import { DataTable } from "@/app/_components/table/DataTable";
import { ColumnData } from "@/app/_components/table/types";
import { useCfaAdmin } from "@/app/_hooks/useCfaAdmin";
import { CONTACT_ADDRESS } from "@/common/constants/product";
import { _delete, _get, _post, _put } from "@/common/httpClient";
import { getServerErrorMessage } from "@/common/rateLimit";

import InvitationSidePanel from "./InvitationSidePanel";
import { InviteMissionLocaleSection } from "./InviteMissionLocaleSection";
import styles from "./RolesHabilitationsClient.module.css";

interface Member {
  _id: string;
  nom: string;
  prenom: string;
  email: string;
  telephone?: string;
  account_status: "PENDING_ADMIN_VALIDATION" | "PENDING_EMAIL_VALIDATION" | "CONFIRMED";
  created_at: string;
  confirmed_at?: string;
  last_connection?: string;
  organisation_role?: "admin" | "member";
  fonction?: string;
  service?: string;
}

interface Invitation {
  _id: string;
  email: string;
  created_at: string;
  role?: "admin" | "member";
}

function ActivationDateCell({ dateString }: { dateString?: string | null }) {
  if (!dateString) return <span>—</span>;
  try {
    const date = new Date(dateString);
    const formatted = format(date, "dd/MM/yyyy", { locale: frLocale });
    const relative = formatDistanceToNow(date, { locale: frLocale, addSuffix: true });
    return (
      <div className={styles.activationDate}>
        <div>{formatted}</div>
        <div className={styles.activationDateRelative}>{relative}</div>
      </div>
    );
  } catch {
    return <span>—</span>;
  }
}

const deleteMembreModal = createModal({
  id: "delete-membre",
  isOpenedByDefault: false,
});

const cancelInvitationModal = createModal({
  id: "cancel-invitation",
  isOpenedByDefault: false,
});

const roleChangeModal = createModal({
  id: "role-change-member",
  isOpenedByDefault: false,
});

const centered = (text: string) => <div className={styles.centered}>{text}</div>;

function AdminTag() {
  return (
    <Badge severity="info" noIcon small as="span">
      Admin
    </Badge>
  );
}

const COLUMNS: ColumnData[] = [
  { label: "Nom et prénom", dataKey: "nom", width: "22%" },
  { label: centered("Téléphone"), dataKey: "telephone", width: "12%", sortable: false },
  { label: centered("Courriel"), dataKey: "email", width: "20%" },
  { label: "Intitulé de poste", dataKey: "fonction", width: "10%", sortable: false },
  { label: centered("Date d'activation"), dataKey: "dateActivation", width: "23%" },
  { label: centered("Actions"), dataKey: "actions", width: "14%", sortable: false },
];

const COLUMNS_AVEC_SERVICE: ColumnData[] = [
  { label: "Nom et prénom", dataKey: "nom", width: "18%" },
  { label: "Service", dataKey: "service", width: "14%" },
  { label: centered("Téléphone"), dataKey: "telephone", width: "11%", sortable: false },
  { label: centered("Courriel"), dataKey: "email", width: "18%" },
  { label: "Intitulé de poste", dataKey: "fonction", width: "9%", sortable: false },
  { label: centered("Date d'activation"), dataKey: "dateActivation", width: "17%" },
  { label: centered("Actions"), dataKey: "actions", width: "13%", sortable: false },
];

interface RolesHabilitationsClientProps {
  /** Montage /cfa/roles-habilitations : réservé aux admins de CFA ML-beta, les autres sont renvoyés vers /cfa. */
  requireCfaAdmin?: boolean;
  description?: string;
}

export default function RolesHabilitationsClient({
  requireCfaAdmin,
  description = "Retrouvez ici l'ensemble des utilisateurs habilités à consulter les données des apprenants, utiliser le service et demander des collaborations avec les Missions Locales.",
}: RolesHabilitationsClientProps) {
  const { user, isCfaAdmin } = useCfaAdmin();
  const router = useRouter();
  const canDisplay = requireCfaAdmin ? isCfaAdmin : true;
  const avecAdministrateurs = organisationAvecAdministrateurs(user?.organisation?.type);
  const peutGerer = !avecAdministrateurs || user?.organisation_role === "admin" || user?.impersonating === true;
  const libelleStructure = user?.organisation?.type === "ORGANISME_FORMATION" ? "l'établissement" : "l'organisation";
  const [feedback, setFeedback] = useState<{ severity: "success" | "error"; message: string } | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [isInvitationPanelOpen, setIsInvitationPanelOpen] = useState(false);
  const pendingDeleteRef = useRef<{ userId: string; email: string } | null>(null);
  const pendingCancelRef = useRef<string | null>(null);
  const [pendingRoleChange, setPendingRoleChange] = useState<{
    userId: string;
    email: string;
    newRole: "admin" | "member";
  } | null>(null);
  const [roleChangeError, setRoleChangeError] = useState<string | null>(null);

  const {
    data: membres,
    isLoading: isLoadingMembres,
    refetch: refetchMembres,
  } = useQuery<Member[]>({
    queryKey: ["organisation-membres"],
    queryFn: () => _get("/api/v1/organisation/membres"),
    enabled: canDisplay,
  });

  const {
    data: invitations,
    isLoading: isLoadingInvitations,
    refetch: refetchInvitations,
  } = useQuery<Invitation[]>({
    queryKey: ["organisation-invitations"],
    queryFn: () => _get("/api/v1/organisation/invitations"),
    enabled: canDisplay,
  });

  const openDeleteMembreModal = useCallback((userId: string, email: string) => {
    pendingDeleteRef.current = { userId, email };
    deleteMembreModal.open();
  }, []);

  const confirmDeleteMembre = useCallback(async () => {
    const pending = pendingDeleteRef.current;
    if (!pending) return;
    try {
      await _delete(`/api/v1/organisation/membres/${pending.userId}`);
      await refetchMembres();
      setFeedback({ severity: "success", message: "L'utilisateur a été supprimé" });
    } catch (err) {
      setFeedback({ severity: "error", message: getServerErrorMessage(err, "Une erreur est survenue") });
    }
  }, [refetchMembres]);

  const handleResendInvitation = useCallback(async (invitationId: string) => {
    try {
      await _post(`/api/v1/organisation/invitations/${invitationId}/resend`);
      setFeedback({ severity: "success", message: "L'email d'invitation a été renvoyé" });
    } catch (err) {
      setFeedback({ severity: "error", message: getServerErrorMessage(err, "Une erreur est survenue") });
    }
  }, []);

  const handleValidateMembre = useCallback(
    async (userId: string) => {
      try {
        await _post(`/api/v1/organisation/membres/${userId}/validate`);
        await refetchMembres();
        setFeedback({ severity: "success", message: "Le membre a été validé" });
      } catch (err) {
        setFeedback({ severity: "error", message: getServerErrorMessage(err, "Une erreur est survenue") });
      }
    },
    [refetchMembres]
  );

  const handleRejectMembre = useCallback(
    async (userId: string) => {
      try {
        await _post(`/api/v1/organisation/membres/${userId}/reject`);
        await refetchMembres();
        setFeedback({ severity: "success", message: "Le membre a été refusé" });
      } catch (err) {
        setFeedback({ severity: "error", message: getServerErrorMessage(err, "Une erreur est survenue") });
      }
    },
    [refetchMembres]
  );

  const openCancelInvitationModal = useCallback((invitationId: string) => {
    pendingCancelRef.current = invitationId;
    cancelInvitationModal.open();
  }, []);

  const confirmCancelInvitation = useCallback(async () => {
    const invitationId = pendingCancelRef.current;
    if (!invitationId) return;
    try {
      await _delete(`/api/v1/organisation/invitations/${invitationId}`);
      await refetchInvitations();
      setFeedback({ severity: "success", message: "L'invitation a été annulée" });
    } catch (err) {
      setFeedback({ severity: "error", message: getServerErrorMessage(err, "Une erreur est survenue") });
    }
  }, [refetchInvitations]);

  const openRoleChangeModal = useCallback((userId: string, email: string, currentRole: "admin" | "member") => {
    setRoleChangeError(null);
    setPendingRoleChange({ userId, email, newRole: currentRole === "admin" ? "member" : "admin" });
    roleChangeModal.open();
  }, []);

  const confirmRoleChange = useCallback(async () => {
    const pending = pendingRoleChange;
    if (!pending) return;
    setRoleChangeError(null);
    try {
      await _put(`/api/v1/organisation/membres/${pending.userId}/role`, { role: pending.newRole });
      roleChangeModal.close();
      await refetchMembres();
      setFeedback({
        severity: "success",
        message:
          pending.newRole === "admin"
            ? "L'utilisateur a été promu administrateur"
            : "L'utilisateur n'est plus administrateur",
      });
    } catch (err) {
      setRoleChangeError(getServerErrorMessage(err, "Une erreur est survenue"));
    }
  }, [pendingRoleChange, refetchMembres]);

  const handleInvitationSuccess = useCallback(
    async (message?: string) => {
      await refetchMembres();
      await refetchInvitations();
      if (message) {
        setFeedback({ severity: "success", message });
      }
    },
    [refetchMembres, refetchInvitations]
  );

  const filteredMembres = useMemo(() => {
    if (!membres) return [];
    if (!searchTerm) return membres;
    const term = searchTerm.toLowerCase();
    return membres.filter(
      (m) =>
        m.nom?.toLowerCase().includes(term) ||
        m.prenom?.toLowerCase().includes(term) ||
        m.email?.toLowerCase().includes(term)
    );
  }, [membres, searchTerm]);

  const filteredInvitations = useMemo(() => {
    if (!invitations) return [];
    if (!searchTerm) return invitations;
    const term = searchTerm.toLowerCase();
    return invitations.filter((inv) => inv.email?.toLowerCase().includes(term));
  }, [invitations, searchTerm]);

  const avecService = useMemo(() => (membres ?? []).some((m) => m.service), [membres]);
  const aucunAdmin = useMemo(
    () => !!membres && !membres.some((m) => m.account_status === "CONFIRMED" && m.organisation_role === "admin"),
    [membres]
  );

  const tableData = useMemo(() => {
    const membresRows = filteredMembres.map((m) => ({
      _id: m._id,
      rawData: {
        nom: `${m.nom ?? ""} ${m.prenom ?? ""}`.trim(),
        service: m.service ?? "",
        telephone: m.telephone ?? "",
        email: m.email,
        fonction: m.fonction ?? "",
        dateActivation: m.confirmed_at ?? m.created_at ?? "",
        actions: "",
      },
      element: {
        nom: (
          <span className={styles.nameCell}>
            <span>
              {m.nom} {m.prenom}
              {user?.email === m.email && <span className={styles.youSuffix}> (vous)</span>}
            </span>
            {avecAdministrateurs && m.organisation_role === "admin" && <AdminTag />}
            {m.account_status === "PENDING_ADMIN_VALIDATION" && (
              <Badge small noIcon severity="warning">
                En attente de validation
              </Badge>
            )}
          </span>
        ),
        service: m.service ?? "—",
        telephone: <div className={styles.textCenter}>{m.telephone || "—"}</div>,
        email: <div className={styles.textCenter}>{m.email}</div>,
        fonction: (
          <div title={m.fonction || ""} className={styles.fonctionCell}>
            {m.fonction || "—"}
          </div>
        ),
        dateActivation: (
          <div className={styles.textCenter}>
            <ActivationDateCell dateString={m.confirmed_at ?? m.created_at} />
          </div>
        ),
        actions: (
          <div className={styles.actionsCell}>
            {peutGerer && user?.email !== m.email ? (
              m.account_status === "PENDING_ADMIN_VALIDATION" ? (
                <>
                  <Button
                    iconId="fr-icon-check-line"
                    priority="tertiary no outline"
                    size="small"
                    title="Valider le compte"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleValidateMembre(m._id);
                    }}
                  />
                  <Button
                    iconId="fr-icon-close-line"
                    priority="secondary"
                    size="small"
                    title="Refuser la demande"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRejectMembre(m._id);
                    }}
                  />
                </>
              ) : (
                <>
                  {avecAdministrateurs && (
                    <Button
                      iconId={m.organisation_role === "admin" ? "ri-shield-line" : "ri-shield-star-line"}
                      priority="tertiary no outline"
                      size="small"
                      title={
                        m.organisation_role === "admin" ? "Retirer le rôle administrateur" : "Promouvoir administrateur"
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        openRoleChangeModal(m._id, m.email, m.organisation_role ?? "member");
                      }}
                    />
                  )}
                  <Button
                    iconId="fr-icon-close-line"
                    priority="secondary"
                    size="small"
                    title="Retirer l'accès"
                    onClick={(e) => {
                      e.stopPropagation();
                      openDeleteMembreModal(m._id, m.email);
                    }}
                  />
                </>
              )
            ) : null}
          </div>
        ),
      },
    }));

    const invitationsRows = filteredInvitations.map((inv) => ({
      _id: inv._id,
      rawData: {
        nom: "",
        service: "",
        telephone: "",
        email: inv.email,
        fonction: "",
        dateActivation: "",
        actions: "",
      },
      element: {
        nom: (
          <span className={styles.invitationCell}>
            {inv.email}
            <Badge small noIcon severity="warning">
              En attente
            </Badge>
            {avecAdministrateurs && inv.role === "admin" && <AdminTag />}
          </span>
        ),
        service: "—",
        telephone: <div className={styles.textCenter}>—</div>,
        email: <div className={styles.textCenter}>{inv.email}</div>,
        fonction: "—",
        dateActivation: <div className={styles.textCenter}>—</div>,
        actions: peutGerer ? (
          <div className={styles.actionsCell}>
            <Button
              iconId="fr-icon-mail-line"
              priority="tertiary no outline"
              size="small"
              title="Renvoyer l'invitation"
              onClick={(e) => {
                e.stopPropagation();
                handleResendInvitation(inv._id);
              }}
            />
            <Button
              iconId="fr-icon-close-line"
              priority="secondary"
              size="small"
              title="Annuler l'invitation"
              onClick={(e) => {
                e.stopPropagation();
                openCancelInvitationModal(inv._id);
              }}
            />
          </div>
        ) : null,
      },
    }));

    return [...membresRows, ...invitationsRows];
  }, [
    filteredMembres,
    filteredInvitations,
    user?.email,
    peutGerer,
    avecAdministrateurs,
    openDeleteMembreModal,
    openRoleChangeModal,
    handleResendInvitation,
    openCancelInvitationModal,
    handleValidateMembre,
    handleRejectMembre,
  ]);

  const isLoading = isLoadingMembres || isLoadingInvitations;

  const estDdets = user?.organisation?.type === "DDETS";
  const contact = <a href={`mailto:${CONTACT_ADDRESS}`}>{CONTACT_ADDRESS}</a>;
  const messageNonAdmin = aucunAdmin ? (
    estDdets ? (
      <>
        Votre organisation n&apos;a pas encore d&apos;administrateur. Les administrateurs de la DREETS de votre région
        peuvent valider ou retirer des utilisateurs. À défaut, ou pour désigner un administrateur, écrivez-nous à{" "}
        {contact}.
      </>
    ) : (
      <>Votre organisation n&apos;a pas encore d&apos;administrateur. Pour en désigner un, écrivez-nous à {contact}.</>
    )
  ) : estDdets ? (
    "Seuls les administrateurs de votre organisation peuvent ajouter des utilisateurs. Ceux de la DREETS de votre région peuvent aussi valider ou retirer des utilisateurs."
  ) : (
    "Seuls les administrateurs de votre organisation peuvent ajouter, valider ou retirer des utilisateurs."
  );

  // Filet si la session change en cours de route ; la page redirige déjà côté serveur.
  useEffect(() => {
    if (!canDisplay) {
      router.replace("/cfa");
    }
  }, [canDisplay, router]);

  if (!canDisplay) {
    return null;
  }

  return (
    <>
      <deleteMembreModal.Component
        title="Supprimer l'accès"
        buttons={[
          { children: "Annuler", doClosesModal: true, priority: "secondary" },
          {
            children: "Confirmer",
            doClosesModal: true,
            priority: "primary",
            onClick: confirmDeleteMembre,
          },
        ]}
      >
        Voulez-vous vraiment supprimer l&apos;accès de cet utilisateur ?
      </deleteMembreModal.Component>
      <cancelInvitationModal.Component
        title="Annuler l'invitation"
        buttons={[
          { children: "Annuler", doClosesModal: true, priority: "secondary" },
          {
            children: "Confirmer",
            doClosesModal: true,
            priority: "primary",
            onClick: confirmCancelInvitation,
          },
        ]}
      >
        Voulez-vous vraiment annuler cette invitation ?
      </cancelInvitationModal.Component>
      <roleChangeModal.Component
        title={pendingRoleChange?.newRole === "admin" ? "Promouvoir administrateur" : "Retirer le rôle administrateur"}
        buttons={[
          { children: "Annuler", doClosesModal: true, priority: "secondary" },
          {
            children: "Confirmer",
            priority: "primary",
            doClosesModal: false,
            nativeButtonProps: { type: "button" },
            onClick: confirmRoleChange,
          },
        ]}
      >
        {roleChangeError && (
          <Alert
            severity="error"
            title={roleChangeError}
            description=""
            small
            closable
            onClose={() => setRoleChangeError(null)}
            className="fr-mb-2w"
          />
        )}
        {pendingRoleChange?.newRole === "admin"
          ? `Voulez-vous vraiment promouvoir ${pendingRoleChange?.email} en administrateur ? Cette personne pourra gérer les utilisateurs de ${libelleStructure}.`
          : `Voulez-vous vraiment retirer le rôle administrateur à ${pendingRoleChange?.email} ? Cette personne ne pourra plus gérer les utilisateurs.`}
      </roleChangeModal.Component>
      <div>
        <PageHeader title="Rôles et habilitations" intro={description} />

        {feedback && (
          <Alert
            severity={feedback.severity}
            title={feedback.message}
            description=""
            small
            closable
            onClose={() => setFeedback(null)}
            className="fr-mb-2w"
          />
        )}

        <div className={styles.topBar}>
          <div className={styles.searchWrapper}>
            <SearchField
              label="Cherchez un utilisateur"
              inputClassName={styles.searchInput}
              value={searchTerm}
              onChange={setSearchTerm}
            />
          </div>
          {peutGerer && (
            <Button iconId="fr-icon-add-line" iconPosition="right" onClick={() => setIsInvitationPanelOpen(true)}>
              Ajouter un utilisateur
            </Button>
          )}
        </div>

        {!peutGerer && <Alert severity="info" small description={messageNonAdmin} className="fr-mb-2w" />}

        {user?.organisation?.type === "ADMINISTRATEUR" && <InviteMissionLocaleSection />}

        {isLoading ? (
          <div className={styles.skeletonContainer}>
            {[...Array(6)].map((_, i) => (
              <div key={i} className={styles.skeletonItem} />
            ))}
          </div>
        ) : (
          <DataTable
            data={tableData}
            columns={avecService ? COLUMNS_AVEC_SERVICE : COLUMNS}
            emptyMessage="Aucun utilisateur trouvé"
            hasPagination={false}
          />
        )}
      </div>
      <InvitationSidePanel
        withRoles={avecAdministrateurs}
        isOpen={isInvitationPanelOpen}
        onClose={() => setIsInvitationPanelOpen(false)}
        onSuccess={handleInvitationSuccess}
      />
    </>
  );
}
