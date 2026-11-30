import type { NextConfig } from "next";

// 项目站点的仓库名在地址中，个人站点和自定义域名通常部署在根路径。
const basePath = new URL(process.env.SITE_URL || "http://localhost:3000").pathname.replace(/\/$/, "");

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  // 保留项目已有的研发约定，避免开发服务器自动改写 AGENTS.md。
  agentRules: false,
  // 预览保持与生产页面一致，错误仍会输出到开发终端。
  devIndicators: false,
};

export default nextConfig;
