# Ethan / log

Ethan 的开发者博客。页面使用 React、TypeScript、Vite 与 [UI SDK](https://ui-sdk.dev/) 构建，文章和短笔记使用 Markdown 编写。

## 本地开发

建议使用 Node.js 24。首次运行时在项目根目录执行以下命令。

```sh
npm ci
npm run dev
```

打开终端显示的本地地址。修改 Markdown 或前端组件后会自动刷新。使用 `PREVIEW_DRAFTS=true npm run dev` 可以在本地预览草稿。

## 发布内容

将长文章保存到 `content/posts/`，短笔记保存到 `content/notes/`。文件名由小写英文字母、数字和连字符组成。例如 `my-first-post.md` 的地址为 `/posts/my-first-post/`。既有文章的文件名应保留，以便旧链接继续使用。

```markdown
---
title: "用 Markdown 记录一次实验"
description: "这次实验想解决什么问题，得到了什么结果。"
date: "2026-11-30"
tags: ["实验"]
category: "实践"
---

写下你的第一段正文。

## 实验过程

记录步骤、结果和结论。
```

日期需要保留引号。添加 `draft: true` 可以将文章标为草稿，生产构建总会过滤草稿。配图放在 `public/images/`，下载文件放在 `public/experiments/`，正文使用以 `/` 开头的地址引用。下面是一条配图示例。

```markdown
![不同方案耗时的比较图](/images/my-first-post/chart.png)
```

归档、标签、RSS 与站点地图会随内容自动更新。

## 静态构建与部署

```sh
npm run build
npm run preview
```

构建会运行 TypeScript 检查，然后在 `dist/` 生成首页、归档、笔记、标签和每篇文章的完整 HTML，以及 `404.html`、`feed.xml`、`sitemap.xml` 和 `robots.txt`。可以把整个 `dist/` 放到静态主机，所有旧文章地址都可以直接访问。单独检查类型可运行 `npm run typecheck`。

在 GitHub 仓库选择 **Settings → Pages → Source → GitHub Actions** 后，推送到 `main` 将运行发布工作流。工作流会从 Pages 配置读取站点的完整地址。本地构建默认使用 `https://ethanyu-dev.github.io` 生成绝对链接，如需指定域名或部署到子目录，将实际地址写入 `.env.local` 后重新构建。

```dotenv
SITE_URL=https://example.com/blog
```
