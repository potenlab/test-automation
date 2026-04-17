import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "better-sqlite3",
    "@remotion/bundler",
    "@remotion/renderer",
    "@remotion/compositor-darwin-arm64",
    "@remotion/compositor-darwin-x64",
    "@remotion/compositor-linux-x64",
    "@remotion/compositor-linux-arm64",
    "@remotion/compositor-win32-x64",
    "esbuild",
  ],
};

export default nextConfig;
