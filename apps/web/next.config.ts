import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@ht/shared', '@ht/db'],
  // PGlite ships WASM + data files; keep it out of the server bundle.
  serverExternalPackages: ['@electric-sql/pglite', '@electric-sql/pglite-pgvector'],
  poweredByHeader: false,
};
export default config;
