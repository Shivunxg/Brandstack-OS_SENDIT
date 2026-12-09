/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@brandstack/db", "@brandstack/types"],
  experimental: {
    serverComponentsExternalPackages: ["@prisma/client"],
  },
};

export default nextConfig;
