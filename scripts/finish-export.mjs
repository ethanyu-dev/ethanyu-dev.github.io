import { existsSync, readFileSync, rmSync } from "node:fs";

// GitHub Pages 只读取导出文件，无法使用 Next 的状态码。移除静态生成占位的
// 404 文件，让不存在的地址正常返回 404，同时保留恰好名为 __empty__ 的真实标签。
for (const section of ["posts", "notes", "tags"]) {
  const route = `${section}/__empty__`;
  const output = `out/${route}`;
  if (!existsSync(output)) continue;

  const meta = JSON.parse(readFileSync(`.next/server/app/${route}.meta`, "utf8"));
  if (meta.status === 404) rmSync(output, { recursive: true });
}
