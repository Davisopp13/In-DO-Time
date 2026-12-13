import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  images: { unoptimized: true },
  async headers() {
    return ["/", "/cloud", "/api/:path*", "/sw.js"].map((source) => ({
      source,
      headers: [
        { key: "Cache-Control", value: "private, no-store, max-age=0" },
      ],
    }));
  },
};
export default config;
