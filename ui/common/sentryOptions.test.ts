import type { Event } from "@sentry/nextjs";
import { describe, expect, it, vi } from "vitest";

import { buildUiSentryOptions } from "./sentryOptions";

vi.mock("@/config.public", () => ({
  publicConfig: { env: "production", baseUrl: "https://example.test", version: "test", sentry_dsn: "" },
}));

const withException = (type: string, value: string): Event => ({ exception: { values: [{ type, value }] } });

describe("buildUiSentryOptions", () => {
  it.each(["next-server", "next-edge"] as const)("rejette un 401 de l'API rendu en %s", (runtime) => {
    const { beforeSend } = buildUiSentryOptions(runtime);

    expect(beforeSend(withException("AuthError", "Request rejected with status code 401"))).toBeNull();
  });

  it.each(["next-server", "next-edge"] as const)("rejette un en-tête de routeur forgé en %s", (runtime) => {
    const { beforeSend } = buildUiSentryOptions(runtime);

    expect(beforeSend(withException("Error", "The router state header was sent but could not be parsed."))).toBeNull();
  });

  it.each(["next-client", "next-server", "next-edge"] as const)(
    "retire les jetons des fils d'Ariane et des transactions en %s",
    (runtime) => {
      const { beforeBreadcrumb, beforeSendTransaction } = buildUiSentryOptions(runtime);

      expect(
        beforeBreadcrumb({ category: "navigation", data: { from: "/", to: "/auth/connexion?invitationToken=jeton" } })
          .data
      ).toEqual({ from: "/", to: "/auth/connexion" });
      expect(
        beforeSendTransaction({ type: "transaction", request: { url: "https://cfas.example/?activationToken=jeton" } })
          .request?.url
      ).toBe("https://cfas.example/");
    }
  );

  it("conserve une vraie erreur de rendu serveur", () => {
    const { beforeSend } = buildUiSentryOptions("next-server");

    expect(beforeSend(withException("TypeError", "Cannot read properties of undefined"))).not.toBeNull();
  });

  it("ne rejette pas le réseau coupé côté serveur, qui y signale une panne d'API", () => {
    const { beforeSend } = buildUiSentryOptions("next-server");

    expect(beforeSend(withException("TypeError", "Failed to fetch"))).not.toBeNull();
  });
});
