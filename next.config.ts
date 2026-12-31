import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Resetting the sample data reads this image on the server.
  outputFileTracingIncludes: { "/dashboard": ["./src/db/sample/spring-card-banner.png"] },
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
