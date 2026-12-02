import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // The app shell is intentionally browser-only (demo data lives in localStorage, see store-provider.tsx),
  // so only segments that explicitly export `instant` are validated for instant navigation.
  experimental: {
    instantInsights: { validationLevel: "manual-warning" },
  },
  partialPrefetching: true,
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
