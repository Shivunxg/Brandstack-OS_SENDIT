import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@brandstack/db", "@brandstack/types"],
  serverExternalPackages: ["@prisma/client"],
};

export default nextConfig;
