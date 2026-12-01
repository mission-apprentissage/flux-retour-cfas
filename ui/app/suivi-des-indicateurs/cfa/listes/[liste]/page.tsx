import { notFound } from "next/navigation";
import { Suspense } from "react";

import { cfaListeFromSlug } from "@/app/_components/statistiques/cfaListes";
import { CfaListeView } from "@/app/_components/statistiques/views/CfaListeView";

interface CfaListePageProps {
  params: Promise<{ liste: string }>;
}

export default async function CfaListePage({ params }: CfaListePageProps) {
  const definition = cfaListeFromSlug((await params).liste);
  if (!definition) notFound();

  return (
    <Suspense>
      <CfaListeView liste={definition.liste} />
    </Suspense>
  );
}
