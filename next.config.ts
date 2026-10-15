import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page in the app reads the signed-in user, so it renders per request.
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
