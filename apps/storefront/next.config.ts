import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@brandstack/db", "@brandstack/types"],
  images: {
    // Allow images from common upload providers
    remotePatterns: [
      { protocol: "https", hostname: "**.amazonaws.com" },
      { protocol: "https", hostname: "**.cloudinary.com" },
      { protocol: "https", hostname: "storage.googleapis.com" },
    ],
  },
  // Silence the Prisma edge-runtime warning in Next.js App Router
  serverExternalPackages: ["@prisma/client"],
};

export default nextConfig;
