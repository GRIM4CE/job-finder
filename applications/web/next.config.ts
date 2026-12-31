import type { NextConfig } from "next";
import { TRACING_ROOT } from "./standalone-output.ts";

const nextSettings: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: TRACING_ROOT,
  // The migration runner reads the SQL files from disk when the server starts.
  outputFileTracingIncludes: {
    "/*": ["../../packages/database/migrations/*.sql"],
  },
  turbopack: { root: TRACING_ROOT },
  transpilePackages: [
    "@job-finder/sign-in",
    "@job-finder/database",
    "@job-finder/design-system",
    "@job-finder/gmail-client",
    "@job-finder/http-client",
    "@job-finder/portfolio-client",
    "@job-finder/anthropic-client",
    "@job-finder/posting-reading",
    "@job-finder/posting-scoring",
    "@job-finder/resume-building",
    "@job-finder/utilities",
  ],
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextSettings;
