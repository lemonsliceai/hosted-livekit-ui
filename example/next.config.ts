import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // This app sits inside the package and depends on it through file:..
  // The trace root has to include that package, or a deploy drops it.
  outputFileTracingRoot: path.join(__dirname, ".."),
  // The combine route runs ffmpeg-static's ffmpeg. Bundling the package breaks its path to the
  // binary, and a deploy only ships the binary if it's listed here.
  serverExternalPackages: ["ffmpeg-static"],
  outputFileTracingIncludes: {
    "/api/lemonslice/call-capture/combine": ["./node_modules/.pnpm/ffmpeg-static@*/node_modules/ffmpeg-static/ffmpeg"],
  },
};

export default nextConfig;
