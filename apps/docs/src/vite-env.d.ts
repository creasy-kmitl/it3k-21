/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The main IT3Kings site, set per stage by packages/infra/alchemy.run.ts. */
  readonly VITE_WEB_URL?: string;
  /** The stage (`prod`, `staging`, `pr-<n>`); only prod may be indexed. Set by alchemy.run.ts. */
  readonly VITE_DEPLOY_ENV?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
