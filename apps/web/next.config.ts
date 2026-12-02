import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ['@optica/shared', '@optica/config', '@optica/validators'],
  cacheComponents: true,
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
