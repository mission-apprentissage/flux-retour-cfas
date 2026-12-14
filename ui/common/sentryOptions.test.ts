import type { Event } from "@sentry/nextjs";
import { describe, expect, it, vi } from "vitest";

import { buildUiSentryOptions } from "./sentryOptions";

vi.mock("@/config.public", () => ({
  publicConfig: { env: "production", baseUrl: "https://example.test", version: "test", sentry_dsn: "" },
}));

const withException = (type: string, value: string): Event => ({ exception: { values: [{ type, value }] } });

const withFrames = (...filenames: string[]): Event => ({
  exception: {
    values: [
      {
        type: "TypeError",
        value: "x",
        stacktrace: { frames: filenames.map((filename) => ({ filename, in_app: true })) },
      },
    ],
  },
});

function rewriteFrames(runtime: "next-client" | "next-server" | "next-edge") {
  const integration = buildUiSentryOptions(runtime).integrations.find(({ name }) => name === "RewriteFrames");
  return integration?.processEvent as ((event: Event) => Event) | undefined;
}

const PAGE_CHUNK = "https://cfas.example/_next/static/chunks/app/(ml-detail)/mission-locale/%5Bid%5D/page-0a1b2c.js";
const FRAMEWORK_CHUNK = "https://cfas.example/_next/static/chunks/framework-0a1b2c3d.js";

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

  it("garde l'adresse réelle des cadres du navigateur et marque les chunks de Next hors application", () => {
    const frames = rewriteFrames("next-client")?.(withFrames(PAGE_CHUNK, FRAMEWORK_CHUNK)).exception?.values?.[0]
      ?.stacktrace?.frames;

    expect(frames).toEqual([
      { filename: PAGE_CHUNK, in_app: true },
      { filename: FRAMEWORK_CHUNK, in_app: false },
    ]);
  });

  it("rejette toujours une erreur d'extension remontée à travers les chunks de Next", () => {
    const { beforeSend } = buildUiSentryOptions("next-client");
    const event = rewriteFrames("next-client")?.(withFrames("chrome-extension://abcd/content.js", FRAMEWORK_CHUNK));

    expect(event && beforeSend(event)).toBeNull();
  });

  it.each(["next-server", "next-edge"] as const)("ne réécrit pas les cadres en %s", (runtime) => {
    expect(rewriteFrames(runtime)).toBeUndefined();
  });
});
