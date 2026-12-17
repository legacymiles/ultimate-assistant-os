/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async redirects() {
    // Old links from the studio's copy of the game land on the game.
    return [
      { source: "/apps/gods-army", destination: "/", permanent: false },
      { source: "/apps/gods-army/:path*", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;

import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
initOpenNextCloudflareForDev();
