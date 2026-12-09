import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@ourly/core", "@ourly/data", "@ourly/theme"],
  reactStrictMode: true,
};

export default config;
