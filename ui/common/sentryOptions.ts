import { extraErrorDataIntegration, rewriteFramesIntegration } from "@sentry/integrations";
import type { Breadcrumb, Event, StackFrame } from "@sentry/nextjs";
import {
  BROWSER_DROP_REASONS,
  DENY_URLS,
  ignoreErrorsFor,
  NEXT_DROP_REASONS,
  type DropReason,
} from "shared/observability/sentryNoise";
import {
  buildBeforeSend,
  scrubBreadcrumb,
  scrubPii,
  scrubTransaction,
  type SentryEventLike,
} from "shared/observability/sentryPolicy";

import { publicConfig } from "@/config.public";

export type UiRuntime = "next-client" | "next-server" | "next-edge";

/**
 * Le navigateur est le seul runtime concerné par les chunks, le réseau coupé et
 * les extensions. Le contrôle de flux de Next et les 401/403 de l'API, eux, sont
 * levés au rendu, donc aussi bien côté serveur et edge, comme les requêtes RSC forgées.
 */
const RENDER_DROP_REASONS: readonly DropReason[] = [...NEXT_DROP_REASONS, "expected-auth", "forged-request"];

const DROP_REASONS: Record<UiRuntime, readonly DropReason[]> = {
  "next-client": [...BROWSER_DROP_REASONS, ...NEXT_DROP_REASONS],
  "next-server": RENDER_DROP_REASONS,
  "next-edge": RENDER_DROP_REASONS,
};

const NEXT_INTERNAL_CHUNK =
  /\/_next\/static\/chunks\/(main-|main-app-|polyfills-|webpack-|framework-|framework\.)[0-9a-f]+\.js$/;

/**
 * Remplace la réécriture du SDK en `app:///`, qui suppose des source maps envoyées au build :
 * Sentry télécharge ainsi les `.map` publics. Le filtre des extensions s'appuie sur le marquage des chunks de Next.
 */
export function keepFrameUrl(frame: StackFrame): StackFrame {
  if (frame.filename && NEXT_INTERNAL_CHUNK.test(frame.filename)) frame.in_app = false;
  return frame;
}

export function buildUiSentryOptions(runtime: UiRuntime) {
  const dropReasons = DROP_REASONS[runtime];
  const applyPolicy = buildBeforeSend<SentryEventLike>({ dropReasons });

  return {
    dsn: publicConfig.sentry_dsn,
    tracesSampleRate: publicConfig.env === "production" ? 0.01 : 1.0,
    tracePropagationTargets: [/^https:\/\/[^/]*\.apprentissage\.beta\.gouv\.fr/, publicConfig.baseUrl],
    environment: publicConfig.env,
    enabled: publicConfig.env !== "local",
    release: publicConfig.version,
    normalizeDepth: 8,
    initialScope: { tags: { app_runtime: runtime } },
    ignoreErrors: ignoreErrorsFor(dropReasons),
    // Les frames tierces ne concernent que le navigateur.
    ...(runtime === "next-client" ? { denyUrls: [...DENY_URLS] } : {}),
    // SentryEventLike est volontairement plus permissif que Event : le cast est
    // localisé ici, au seul point de contact avec le SDK.
    beforeSend: (event: Event): Event | null => applyPolicy(event as SentryEventLike) as Event | null,
    // Comme côté API : fils d'Ariane et transactions emportent les URL de l'UI, jetons et recherches compris.
    beforeBreadcrumb: (breadcrumb: Breadcrumb): Breadcrumb => scrubBreadcrumb(breadcrumb),
    beforeSendTransaction: (event: Event): Event => scrubTransaction(scrubPii(event as SentryEventLike)) as Event,
    integrations: [
      extraErrorDataIntegration({ depth: 8 }),
      ...(runtime === "next-client" ? [rewriteFramesIntegration({ iteratee: keepFrameUrl })] : []),
    ],
  };
}
