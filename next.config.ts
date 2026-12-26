import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // This is a fully authenticated, per-user dashboard backed by a synchronous
  // local database, so every page is rendered dynamically. Cache Components
  // (and partial prefetching, which depends on it) add no value here.
  cacheComponents: false,
  serverExternalPackages: ["better-sqlite3", "mongodb", "firebase-admin"],
  experimental: {
    serverActions: {
      // Product images / logos are limited to 2 MB in the storage layer.
      bodySizeLimit: "3mb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
