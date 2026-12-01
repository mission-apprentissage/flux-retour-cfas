import type { Metadata } from "next";

import { ConnectedHeader } from "@/app/_components/ConnectedHeader";
import { UserContextProvider } from "@/app/_components/context/UserContext";
import { Footer } from "@/app/_components/Footer";
import { PublicHeader } from "@/app/_components/PublicHeader";
import { getSession } from "@/app/_utils/session.utils";
import { Providers } from "@/app/providers";

import { isIndicateursUser } from "./access";
import { ImpersonationNotice } from "./ImpersonationNotice";
import { StatistiquesHeader } from "./StatistiquesHeader";
import { StatistiquesMLLayoutClient } from "./StatistiquesMLLayoutClient";
import { StatistiquesPublicLayoutClient } from "./StatistiquesPublicLayoutClient";

export const metadata: Metadata = {
  title: "Suivi des indicateurs | Tableau de bord de l'apprentissage",
};

export default async function StatistiquesLayout({ children }: { children: JSX.Element }) {
  const user = await getSession();

  if (user?.impersonating && !isIndicateursUser(user)) {
    return (
      <Providers>
        <UserContextProvider user={user}>
          <ConnectedHeader />
          <ImpersonationNotice />
          <Footer />
        </UserContextProvider>
      </Providers>
    );
  }

  if (isIndicateursUser(user)) {
    return (
      <Providers>
        <UserContextProvider user={user}>
          <StatistiquesHeader />
          <StatistiquesMLLayoutClient>{children}</StatistiquesMLLayoutClient>
          <Footer />
        </UserContextProvider>
      </Providers>
    );
  }

  return (
    <Providers>
      <PublicHeader withNav={false} />
      <StatistiquesPublicLayoutClient>{children}</StatistiquesPublicLayoutClient>
      <Footer />
    </Providers>
  );
}
