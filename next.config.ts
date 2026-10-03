import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow Playwright / local tools that hit 127.0.0.1 instead of localhost.
  allowedDevOrigins: ["127.0.0.1"],
};

export default nextConfig;

import('@opennextjs/cloudflare').then(m => m.initOpenNextCloudflareForDev());
