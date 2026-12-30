import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Uploads are capped at 4 MB in the intake feature. The extra room covers form overhead.
    serverActions: { bodySizeLimit: "4.4mb" },
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
