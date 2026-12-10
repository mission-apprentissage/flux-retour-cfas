import path from "path";
import { fileURLToPath } from "url";

import { withSentryConfig } from "@sentry/nextjs";
import { withPlausibleProxy } from "next-plausible";

function inline(value) {
  return value.replace(/\s{2,}/g, " ").trim();
}

const contentSecurityPolicy = `
      default-src 'self' https://plausible.io;
      base-uri 'self' https://stats.beta.gouv.fr;
      block-all-mixed-content;
      font-src 'self' https: data:;
      frame-ancestors 'self' https://cfas.apprentissage.beta.gouv.fr;
      frame-src 'self' https://plausible.io https://cfas.apprentissage.beta.gouv.fr https://cfas-recette.apprentissage.beta.gouv.fr https://cfas-preprod.apprentissage.beta.gouv.fr https://plugins.crisp.chat https://www.youtube.com https://www.youtube-nocookie.com https://*.sibforms.com;
      img-src 'self' https://files.tableau-de-bord.apprentissage.beta.gouv.fr https://www.notion.so https://img.notionusercontent.com https://mission-apprentissage.notion.site https://stats.beta.gouv.fr https://client.crisp.chat https://image.crisp.chat data:;
      object-src 'none';
      script-src 'self' 'unsafe-inline' https://plausible.io https://stats.beta.gouv.fr https://client.crisp.chat  ${process.env.NEXT_PUBLIC_ENV === "local" ? "'unsafe-eval' " : ""};
      script-src-attr 'none';
      style-src 'self' https: *.plausible.io 'unsafe-inline';
      connect-src 'self' https://plausible.io https://stats.beta.gouv.fr https://client.crisp.chat https://plugins.crisp.chat wss://client.relay.crisp.chat https://sentry.apprentissage.beta.gouv.fr ${
        process.env.NEXT_PUBLIC_ENV === "local" ? "http://localhost:5001/" : ""
      };
      upgrade-insecure-requests;
`;

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["shared"],
  poweredByHeader: false,
  productionBrowserSourceMaps: true,
  outputFileTracingRoot: path.join(path.dirname(fileURLToPath(import.meta.url)), "../"),
  output: "standalone",
  images: {
    unoptimized: true,
  },
  sassOptions: {
    charset: false,
  },
  sentry: {
    hideSourceMaps: false,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  webpack: (config) => {
    config.module.rules.push({
      test: /\.woff2$/,
      type: "asset/resource",
    });
    // Bson is using top-level await, which is not supported by default in Next.js in client side
    // Probably related to https://github.com/vercel/next.js/issues/54282
    config.resolve.alias.bson = path.join(path.dirname(fileURLToPath(import.meta.resolve("bson"))), "bson.cjs");
    config.resolve.extensionAlias = {
      ".js": [".ts", ".tsx", ".js", ".jsx"],
      ".mjs": [".mts", ".mjs"],
      ".cjs": [".cts", ".cjs"],
    };
    return config;
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: inline(contentSecurityPolicy),
          },
        ],
      },
      {
        // Home page is different based on the user and it's not really static
        source: "/",
        headers: [{ key: "Vary", value: "Cookie" }],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/stats",
        destination: "/",
        permanent: true,
      },
      {
        source: "/questions-reponses",
        destination: "https://aide.cfas.apprentissage.beta.gouv.fr/fr/",
        basePath: false,
        permanent: true,
      },
      {
        source: "/questions-reponses/:path*",
        destination: "https://aide.cfas.apprentissage.beta.gouv.fr/fr/",
        basePath: false,
        permanent: true,
      },
      {
        source: "/comprendre-les-donnees",
        destination: "https://aide.cfas.apprentissage.beta.gouv.fr/fr/",
        basePath: false,
        permanent: true,
      },
      {
        source: "/politique-confidentialite",
        destination: "/politique-de-confidentialite",
        permanent: true,
      },
      {
        source: "/protection-des-donnees",
        destination: "/politique-de-confidentialite",
        permanent: true,
      },
      {
        source: "/mention-information",
        destination: "/politique-de-confidentialite",
        permanent: true,
      },
      {
        source: "/mon-compte",
        destination: "/compte",
        permanent: false,
      },
      {
        source: "/organismes/a-completer",
        destination: "/organismes",
        permanent: true,
      },
      {
        source: "/mission-locale/validation/:path*",
        destination: "/mission-locale",
        permanent: true,
      },
      {
        source: "/sondage",
        destination: "https://tally.so/r/rjv1GN",
        basePath: false,
        permanent: false,
      },
      // Liens RDV WhatsApp déjà envoyés en `/r/<token>` : la route de redirection vit côté
      // backend, joignable uniquement sous /api (nginx n'y proxifie que /api). On renvoie donc
      // ces anciens liens vers /api/r/<token>, que nginx route vers le backend.
      {
        source: "/r/:token",
        destination: "/api/r/:token",
        permanent: false,
      },
      {
        source: "/modele-import-29012025.xlsx",
        destination: "/api/v1/televersement/modele-excel",
        permanent: false,
      },
      // Liens e-mails Brevo de la campagne jeunes ML (flux abandonné) encore en circulation :
      // les pages et l'API campagne ont été supprimées, on évite un 404 sec.
      {
        source: "/campagnes/:path*",
        destination: "/",
        permanent: false,
      },
    ];
  },
};

export default withSentryConfig(
  withPlausibleProxy()(nextConfig),
  { silent: true, dryRun: !process.env.NEXT_PUBLIC_SENTRY_DSN },
  { hideSourcemaps: false }
);
