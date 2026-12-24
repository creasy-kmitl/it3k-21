import * as Alchemy from "alchemy";
import * as Axiom from "@alchemy.run/axiom";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as GitHub from "@alchemy.run/github";
import * as Output from "alchemy/Output";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import "varlock/auto-load";
import { LEGACY_ZONE, OWNER, REPOSITORY, ZONE } from "./repo.ts";
import { disabledAxiomProviders, preserveAxiomResources } from "./stacks/disabled-axiom.ts";

/**
 * Public hostnames, derived from the stage so every environment gets its own
 * pair and no two stages fight over the same record.
 *
 *   prod    -> it3kings.com       / api.it3kings.com       / docs.it3kings.com
 *   pr-42   -> pr-42.it3kings.com / api-pr-42.it3kings.com / docs-pr-42.it3kings.com
 *
 * Read synchronously from `ALCHEMY_STAGE` because `domain` is a plain prop,
 * not an Input. CI sets that variable instead of passing `--stage`.
 *
 * Gated on `GITHUB_ACTIONS` as well, so only CI can ever claim one of these.
 * An unset `ALCHEMY_STAGE` is too weak a guard on its own: a stray export or
 * a sourced `.env` is enough for a laptop to attach `it3kings.com` to its
 * own `live_$USER` worker. That is not hypothetical — it is how prod's
 * hostnames ended up held by `live_suwizx`, and Cloudflare refuses to move a
 * hostname from one Worker to another (`WorkerProvider.ts` raises a hard
 * `Effect.die`), so recovering means deploying the squatting stage again with
 * no hostname. Local deploys stay on workers.dev.
 */
const hostnames = (() => {
  if (!process.env.GITHUB_ACTIONS) return undefined;
  const stage = process.env.ALCHEMY_STAGE;
  if (!stage) return undefined;
  if (stage === "prod") {
    return { web: ZONE, api: `api.${ZONE}`, docs: `docs.${ZONE}` };
  }
  const slug = stage
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return {
    web: `${slug}.${ZONE}`,
    api: `api-${slug}.${ZONE}`,
    docs: `docs-${slug}.${ZONE}`,
  };
})();

/**
 * Hostnames that 301 to this stage's current ones, path and query kept.
 *
 * Only the two long-lived stages ever had addresses worth keeping on
 * `creasy.club`; a preview's dies with its PR. These stay attached to the same
 * Workers that served them, so no link breaks while a stage moves over.
 */
const redirects = (() => {
  switch (hostnames && process.env.ALCHEMY_STAGE) {
    case "prod":
      return {
        web: [`it3k.${LEGACY_ZONE}`, `www.${ZONE}`],
        api: [`it3k-api.${LEGACY_ZONE}`],
        docs: [`it3k-docs.${LEGACY_ZONE}`],
      };
    case "staging":
      return {
        web: [`it3k-staging.${LEGACY_ZONE}`],
        api: [`it3k-api-staging.${LEGACY_ZONE}`],
        docs: [`it3k-docs-staging.${LEGACY_ZONE}`],
      };
    default:
      return { web: [], api: [], docs: [] };
  }
})();

/**
 * Google matches OAuth redirect URIs byte for byte -- no wildcards, no regex
 * -- so a preview's hostname, which only exists while its PR is open, can
 * never be registered. Better Auth's `oAuthProxy` closes that gap: the
 * preview sends Google to a stage that *is* registered, and that stage hands
 * the profile back encrypted without touching its own database.
 *
 * Staging relays rather than prod, so no preview traffic ever reaches prod.
 *
 * Only `pr-*` proxies. prod, staging and localhost each own a registered
 * redirect URI and point `AUTH_PROXY_URL` at themselves, which makes the
 * plugin a no-op. Local development can omit the proxy secret and disable
 * the plugin entirely. Three URIs to register, once:
 *
 *   https://api.it3kings.com/api/auth/callback/google
 *   https://api-staging.it3kings.com/api/auth/callback/google
 *   http://localhost:3000/api/auth/callback/google
 */
const AUTH_RELAY_URL = `https://api-staging.${ZONE}`;
const isPreviewStage = process.env.ALCHEMY_STAGE?.startsWith("pr-") ?? false;
const isAuthRelay = process.env.ALCHEMY_STAGE === "staging";

/**
 * Without a hint D1 lives near whoever creates it, and CI's runners are in the
 * US: staging's first database sat in Virginia, 280 ms away per query. So the
 * stages CI creates are told to live in Asia.
 *
 * prod is left out on purpose. Its database is in Singapore already, and
 * alchemy replaces a database whose hint changes, even from none to where it is.
 *
 * staging names the copy made by `stacks/copy-d1.ts`, which must exist before
 * this deploys: alchemy uses the database that has the name, and creates an
 * empty one if none does.
 */
const ciStage = hostnames && process.env.ALCHEMY_STAGE;
const databaseHome =
  ciStage && ciStage !== "prod"
    ? {
        primaryLocationHint: "apac" as const,
        ...(ciStage === "staging" && { name: "it3k-database-staging-apac" }),
      }
    : {};

export const db = Cloudflare.D1.Database("database", {
  migrations: "../../packages/db/src/migrations",
  ...databaseHome,
  // Keeps staging's old database when the copy takes its place.
}).pipe(Alchemy.RemovalPolicy.retain(ciStage === "staging"));

export const uploads = Cloudflare.R2.Bucket("uploads", {
  // PR previews are disposable; persistent stages never empty a bucket on destroy.
  forceDestroy: isPreviewStage,
});

/**
 * Every stage sends from the same address. `mail.it3kings.com` is onboarded to
 * Email Sending once for the whole account (`wrangler email sending enable
 * mail.it3kings.com`), not per stage, so no stage can tear it down on destroy.
 * Kept in sync with `EMAIL_FROM` in apps/server/src/email/mailer.ts.
 */
export const EMAIL_FROM = "noreply@mail.it3kings.com";

/**
 * Under `alchemy dev` the binding is simulated: `send()` writes each message
 * to `.alchemy/local/email` as a `.eml` and delivers nothing.
 */
export const email = Cloudflare.Email.SendEmail("EMAIL", {
  allowedSenderAddresses: [EMAIL_FROM],
});

/**
 * Routes put emails here and return; the server's `queue()` handler renders
 * and sends them. A slow or failing send never holds up or fails the write
 * that caused it, and a broadcast to a few thousand people is split into
 * small batches instead of one request's worth of subrequests.
 */
export const emailQueue = Cloudflare.Queues.Queue("email-queue");

// Local logs stay in the terminal unless Axiom is explicitly enabled.
// Deployments always provision Axiom, regardless of the dev setting.
export const axiomEnabled = Effect.gen(function* () {
  if (!(yield* Alchemy.ALCHEMY_DEV)) return true;
  return yield* Config.Boolean("AXIOM_DEV_ENABLED").pipe(Config.withDefault(false));
}).pipe(Effect.orDie);

export const axiomProviders = Layer.unwrap(
  axiomEnabled.pipe(
    Effect.map((enabled) => (enabled ? Axiom.providers() : disabledAxiomProviders)),
  ),
);

const stackState = Cloudflare.state();

/**
 * Axiom's Personal plan caps the whole org at three datasets, so a dataset
 * per stage does not fit: staging tried to create `it3k-staging-logs` while
 * the pr-1 preview still held a slot, and Axiom answered 400. Stages now
 * share two datasets split by tier, which leaves a slot spare no matter how
 * many previews are open at once:
 *
 *   prod           -> it3k-prod-logs
 *   staging, pr-*  -> it3k-nonprod-logs
 *
 * Stages pooled into one dataset stay separable at query time through the
 * `environment` field on every event — see the DEPLOY_ENV binding below.
 */
export const observability = Effect.gen(function* () {
  const { stage } = yield* Alchemy.Stack;
  if (!(yield* axiomEnabled)) {
    yield* preserveAxiomResources.pipe(Effect.provide(stackState));
    return {
      runtimeEnv: {
        // Keep bindings as strings even when the remote drain is disabled.
        AXIOM_API_KEY: Redacted.make(""),
        AXIOM_DATASET: "",
        AXIOM_EDGE_URL: "",
        DEPLOY_ENV: stage,
      },
    };
  }
  const tier = stage === "prod" ? "prod" : "nonprod";
  const datasetName = `it3k-${tier}-logs`;

  const dataset = yield* Axiom.Dataset("logs", {
    name: datasetName,
    kind: "axiom:events:v1",
    description: `it3k application logs (${tier})`,
  }).pipe(
    // The provider marks ownership by stamping the creating stage into the
    // dataset's description, so the second stage to reach a shared dataset
    // reads it as someone else's and refuses it. Every stage in a tier is a
    // legitimate owner here, so let them take it over in turn.
    Alchemy.AdoptPolicy.adopt(),
    // `alchemy destroy` on a closed PR must not take staging's logs with it.
    // Both datasets are meant to outlive every stage that writes to them.
    //
    // Caveat: retain also applies to the old generation of a replacement, so
    // a stage whose state still holds a per-stage dataset orphans it on the
    // rename instead of deleting it. Clear those out in the Axiom UI once.
    Alchemy.RemovalPolicy.retain(),
  );
  // Scoped per stage, not per tier: a token is cheap, is not subject to the
  // dataset limit, and its secret is only readable at creation — so a closed
  // PR can revoke its own without stranding the stages that share the dataset.
  const ingest = yield* Axiom.ApiToken("logs-ingest", {
    name: `it3k-${stage}-logs-ingest`,
    datasetCapabilities: {
      [datasetName]: {
        ingest: ["create"],
      },
    },
  });

  return {
    dataset,
    runtimeEnv: {
      AXIOM_API_KEY: ingest.token,
      AXIOM_DATASET: dataset.name,
      AXIOM_EDGE_URL: dataset.edgeDeploymentUrl,
      // Lands on every event as evlog's `environment`. The dataset narrows a
      // query to a tier; this narrows it to a single stage (`staging` vs
      // `pr-42`), which the dataset name no longer encodes.
      DEPLOY_ENV: stage,
    },
  };
});

export const observabilityEnv = observability.pipe(Effect.map(({ runtimeEnv }) => runtimeEnv));

export const observabilityBindings = {
  AXIOM_API_KEY: observabilityEnv.pipe(Effect.map(({ AXIOM_API_KEY }) => AXIOM_API_KEY)),
  AXIOM_DATASET: observabilityEnv.pipe(Effect.map(({ AXIOM_DATASET }) => AXIOM_DATASET)),
  AXIOM_EDGE_URL: observabilityEnv.pipe(Effect.map(({ AXIOM_EDGE_URL }) => AXIOM_EDGE_URL)),
  DEPLOY_ENV: observabilityEnv.pipe(Effect.map(({ DEPLOY_ENV }) => DEPLOY_ENV)),
};

export const server = Cloudflare.Worker("server", {
  main: "../../apps/server/src/index.ts",
  compatibility: {
    flags: ["nodejs_compat"],
  },
  env: {
    DB: db,
    UPLOADS: uploads,
    // Resizes uploaded pictures (apps/server/src/routes/files/variants.ts).
    // `alchemy dev` runs it locally through Sharp.
    IMAGES: Cloudflare.Images.Images("IMAGES"),
    EMAIL: email,
    EMAIL_QUEUE: emailQueue,
    LIVE_HUB: Cloudflare.DurableObject("LiveScoreHub"),
    // The web worker is created after this one, so its URL can't be referenced
    // here without a cycle — deriving both from the stage breaks it. Without a
    // stage there is no public hostname yet, so point at the local dev port.
    CORS_ORIGIN: hostnames ? `https://${hostnames.web}` : "http://localhost:3001",
    BETTER_AUTH_SECRET: Config.Redacted("BETTER_AUTH_SECRET"),
    BETTER_AUTH_URL: Cloudflare.Worker.URL,
    GOOGLE_CLIENT_ID: Config.String("GOOGLE_CLIENT_ID"),
    GOOGLE_SECRET_ID: Config.Redacted("GOOGLE_SECRET_ID"),
    // Optional on every stage: empty values turn Discord linking off.
    DISCORD_CLIENT_ID: Config.String("DISCORD_CLIENT_ID").pipe(Config.withDefault("")),
    DISCORD_CLIENT_SECRET: Config.Redacted("DISCORD_CLIENT_SECRET").pipe(
      Config.withDefault(Redacted.make("")),
    ),
    // Public and optional: the esports Discord invite the web offers after linking.
    DISCORD_INVITE_URL: Config.String("DISCORD_INVITE_URL").pipe(Config.withDefault("")),
    // Equal to BETTER_AUTH_URL unless this is a preview, and the plugin
    // skips proxying entirely when the two match.
    AUTH_PROXY_URL: isPreviewStage ? AUTH_RELAY_URL : Cloudflare.Worker.URL,
    // Shared across stages by design, so it is kept apart from
    // BETTER_AUTH_SECRET: a leaked relay key must not be able to sign a
    // session cookie that prod will accept.
    OAUTH_PROXY_SECRET: Effect.gen(function* () {
      const isDev = yield* Alchemy.ALCHEMY_DEV;
      const secret = Config.Redacted("OAUTH_PROXY_SECRET");
      // Keep the binding a string; an empty dev value disables the plugin.
      return yield* isDev ? secret.pipe(Config.withDefault(Redacted.make(""))) : secret;
    }),
    // Only the relay redirects a browser back to a preview, so only the relay
    // trusts those hostnames. Every other stage keeps the narrow list it has
    // today. Better Auth accepts the wildcard here that Google refuses.
    AUTH_PREVIEW_ORIGINS: isAuthRelay ? `https://pr-*.${ZONE},https://api-pr-*.${ZONE}` : "",
    ...observabilityBindings,
  },
  dev: {
    port: 3000,
  },
  crons: ["0 * * * *"],
  // `?? null` matters: alchemy reads `domain: undefined` as "don't manage
  // custom domains" and leaves whatever is attached in place, while `null`
  // explicitly detaches. Without it a stage that once held a hostname keeps
  // it forever — which is how `live_suwizx` is still squatting on prod's.
  domain: hostnames ? { name: hostnames.api, redirects: redirects.api } : null,
  // A stage with a hostname is served there and only there: its workers.dev
  // URL (and every per-version preview URL) would be a second way in that
  // skips whatever the zone enforces. `url` resolves to the custom domain,
  // so BETTER_AUTH_URL and VITE_SERVER_URL are unaffected. Local deploys
  // have no hostname, so workers.dev stays their only address.
  workersDev: !hostnames,
});

export type ServerEnv = Cloudflare.InferEnv<typeof server>;

export default Alchemy.Stack(
  "it3k",
  {
    providers: Layer.mergeAll(Cloudflare.providers(), axiomProviders, GitHub.providers()),
    state: stackState,
  },
  Effect.gen(function* () {
    const observabilityResources = yield* observability;
    const serverWorker = yield* server;
    const queue = yield* emailQueue;
    yield* Cloudflare.Queues.Consumer("email-consumer", {
      queueId: queue.queueId,
      scriptName: serverWorker.workerName,
      settings: {
        batchSize: 10,
        maxRetries: 5,
        maxWaitTimeMs: 2000,
        retryDelay: 30,
      },
    });
    const webWorker = yield* Cloudflare.Website.Vite("web", {
      rootDir: "../../apps/web",
      compatibility: {
        flags: ["nodejs_compat"],
      },
      env: {
        ...observabilityBindings,
        VITE_SERVER_URL: serverWorker.url.as<string>(),
        // apps/web types its env from `vite/client`, not the worker bindings,
        // so the stage reaches it the same way the API URL does: only
        // `VITE_`-prefixed keys are inlined into `import.meta.env`.
        VITE_DEPLOY_ENV: observabilityBindings.DEPLOY_ENV,
        // The staff sidebar links to the guide. `docsWorker.url` can't be used
        // here because the docs worker already takes this worker's URL, so the
        // two would depend on each other. The hostname is known up front in CI;
        // elsewhere the web app falls back to the local docs dev server.
        ...(hostnames ? { VITE_DOCS_URL: `https://${hostnames.docs}` } : {}),
        // Short links live on the web host (`/l/<slug>`) but are answered by
        // the API, which holds the database. A service binding hands the
        // request straight over, with no second trip through the internet.
        SERVER: serverWorker,
      },
      dev: {
        port: 3001,
      },
      domain: hostnames ? { name: hostnames.web, redirects: redirects.web } : null,
      // See `workersDev` on the server worker.
      workersDev: !hostnames,
    });

    // The user guide (Fumadocs). It holds no data and calls no API; it only
    // links back to the web worker of the same stage.
    const docsWorker = yield* Cloudflare.Website.Vite("docs", {
      rootDir: "../../apps/docs",
      compatibility: {
        flags: ["nodejs_compat"],
      },
      env: {
        VITE_WEB_URL: webWorker.url.as<string>(),
        // Only prod's guide may be indexed; see src/lib/deploy-stage.ts.
        VITE_DEPLOY_ENV: observabilityBindings.DEPLOY_ENV,
      },
      dev: {
        // 3002 is where a second `alchemy dev` lands; 3003 is the email preview.
        port: 3004,
      },
      domain: hostnames ? { name: hostnames.docs, redirects: redirects.docs } : null,
      // See `workersDev` on the server worker.
      workersDev: !hostnames,
    });

    // Keeping the logical id stable means each push edits the same comment
    // instead of piling a new one onto the PR.
    if (process.env.PULL_REQUEST) {
      yield* GitHub.Comment("preview-comment", {
        owner: OWNER,
        repository: REPOSITORY,
        issueNumber: Number(process.env.PULL_REQUEST),
        body: Output.interpolate`## Preview deployed

**Web:** ${webWorker.url}
**API:** ${serverWorker.url}
**Docs:** ${docsWorker.url}

Stage \`${process.env.ALCHEMY_STAGE}\` — built from commit ${process.env.GITHUB_SHA?.slice(0, 7)}.

---
_This comment updates automatically with each push, and the stage is destroyed when the PR closes._`,
      });
    }

    return {
      web: webWorker.url,
      server: serverWorker.url,
      docs: docsWorker.url,
      axiomDataset: observabilityResources.runtimeEnv.AXIOM_DATASET,
    };
  }),
);
