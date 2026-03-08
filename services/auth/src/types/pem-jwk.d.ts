declare module 'pem-jwk' {
  export interface JsonWebKey {
    kty: string;
    n?: string;
    e?: string;
    use?: string;
    alg?: string;
    kid?: string;
  }

  export function pem2jwk(pem: string): JsonWebKey;
}
