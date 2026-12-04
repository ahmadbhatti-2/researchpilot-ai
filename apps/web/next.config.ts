import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // `standalone` lets the Docker image ship only the files the server actually needs.
  output: "standalone",
};

export default nextConfig;
