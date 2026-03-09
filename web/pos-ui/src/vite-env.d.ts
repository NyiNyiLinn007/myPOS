/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_EDGE_WS_URL?: string;
  readonly VITE_DEV_TENANT_ID?: string;
  readonly VITE_DEV_SUB?: string;
  readonly VITE_DEV_ROLES?: string;
  readonly VITE_DEV_SCOPES?: string;
  readonly VITE_DEV_TOKEN_TYPE?: 'user' | 'service';
  readonly VITE_DEFAULT_STORE_ID?: string;
  readonly VITE_DEFAULT_CURRENCY?: string;
  readonly VITE_PAYMENT_PROVIDER?: 'psp-sim' | 'stripe';
  readonly VITE_PAYMENT_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
