/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Prevent webpack from trying to bundle Node.js-only packages used in API routes (Next.js 14)
  experimental: {
    serverComponentsExternalPackages: ["jimp", "jsqr", "cheerio", "dns", "https"],
  },
};

export default nextConfig;
