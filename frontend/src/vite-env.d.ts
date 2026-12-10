/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Backend address when the API is on another site (Vercel). Leave empty for same-site /api. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
