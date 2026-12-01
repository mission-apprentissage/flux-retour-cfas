import { notFound } from "next/navigation";
import { Suspense } from "react";

import { WebinaireTunnelEntree } from "@/app/_components/statistiques/webinaires/WebinaireTunnelEntree";
import { getSession } from "@/app/_utils/session.utils";

import { peutOrganiserWebinaire } from "../../access";

export default async function NouveauWebinairePage() {
  if (!peutOrganiserWebinaire(await getSession())) notFound();

  return (
    <Suspense>
      <WebinaireTunnelEntree />
    </Suspense>
  );
}
