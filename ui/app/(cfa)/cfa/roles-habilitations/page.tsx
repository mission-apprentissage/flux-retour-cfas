import { Metadata } from "next";
import { redirect } from "next/navigation";

import RolesHabilitationsClient from "@/app/_components/roles-habilitations/RolesHabilitationsClient";
import { getSession } from "@/app/_utils/session.utils";

import { CfaContainer } from "../CfaContainer";

export const metadata: Metadata = {
  title: "Rôles et habilitations | Tableau de bord de l'apprentissage",
};

export default async function RolesHabilitationsPage() {
  // Redirection côté serveur : un router.replace pendant le rendu plantait le serveur Next.
  const user = await getSession();
  const estAdminCfa =
    user?.organisation?.type === "ORGANISME_FORMATION" &&
    (user.organisation_role === "admin" || user.impersonating === true);
  if (!estAdminCfa) {
    redirect("/cfa");
  }

  return (
    <CfaContainer>
      <RolesHabilitationsClient requireCfaAdmin />
    </CfaContainer>
  );
}
