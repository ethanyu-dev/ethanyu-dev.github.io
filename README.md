# Ethan / log

Ethan 的开发者博客，用 Markdown 写文章和短笔记，提交到 `main` 后由 GitHub Actions 自动发布到 GitHub Pages。[阅读博客](https://ethanyu-dev.github.io/)

## 从本地发布

在仓库的 `content/posts/` 中新建 Markdown 文件，使用下面的文章模板。配图放在 `public/images/`。写完后，在仓库根目录提交并推送。例如，发布 `my-first-post.md`：

```sh
git add content/posts/my-first-post.md
git commit -m "发布新文章"
git push
```

文章引用了新图片时，也把图片加入这次提交。推送到 `main` 后会自动构建和发布。

## 在 GitHub 上发布文章

1. 登录 GitHub，打开[新建文章](https://github.com/ethanyu-dev/ethanyu-dev.github.io/new/main/content/posts)或[新建短笔记](https://github.com/ethanyu-dev/ethanyu-dev.github.io/new/main/content/notes)。
2. 填写文件名，例如 `my-first-post.md`。使用小写英文字母、数字和单个连字符。文件名决定固定网址，标题可以随时修改。
3. 把下面的模板粘贴进编辑器，替换标题、摘要、日期、标签、分类和正文。保留日期前后的引号。没有标签时可以写 `tags: []`。
4. 点击 **Commit changes…**，提交到 `main`。如果选择先开 Pull Request，合并到 `main` 后才会发布。[查看部署进度](https://github.com/ethanyu-dev/ethanyu-dev.github.io/actions)
5. 部署成功后，到博客首页查看新文章。短笔记会显示在“短笔记”页。归档、标签、RSS 和站点地图都会同步更新。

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

在这里记录步骤、结果和体会。
```

这篇示例若保存在 `content/posts/my-first-post.md`，文章地址就是 `/posts/my-first-post/`。文章列表按日期倒序排列。正文从段落或二级标题开始，页面会显示标题，并用二级标题生成目录。支持 Markdown 表格、任务列表、代码高亮与代码复制。

## 插图和草稿

图片放在 `public/images/`。例如，上传 `public/images/my-first-post/chart.png` 后，正文中就可以这样引用。

```markdown
![不同方案耗时的比较图](/images/my-first-post/chart.png)
```

要保留草稿，在文件顶部的两行 `---` 之间加入 `draft: true`。准备好发布时移除该行或改成 `draft: false`，再提交。草稿会从网站和 RSS 中隐藏，但已提交到公开仓库的 Markdown 源文件仍然公开。把日期写成未来日期也会立即发布。

## 本地预览

安装 Node.js 24.x，在仓库根目录执行以下命令。

```sh
npm ci
npm run dev
```

打开终端显示的地址。要连同草稿一起预览，使用 `PREVIEW_DRAFTS=true npm run dev`。

要检查实际部署的静态文件，可以使用 Python 3 在本机预览。

```sh
npm run build
npm run typecheck
python3 -m http.server 8000 --bind 127.0.0.1 --directory out
```

打开 `http://127.0.0.1:8000/`。构建期间会校验文章文件名和元信息，错误消息会给出需要修正的文件。

## 部署与主题

仓库的 **Settings → Pages → Source** 使用 **GitHub Actions**。工作流会安装锁定的依赖、运行 Next.js 静态构建，并将 `out/` 发布到 Pages。工作流从 Pages 配置读取 `SITE_URL`，供 RSS、站点地图和分享链接使用。本地构建时，可在 `.env.local` 中设置 `SITE_URL=https://ethanyu-dev.github.io`。

站点名称和简介在 `src/lib/site.ts`，布局和配色在 `src/app/globals.css`，导航、正文排版和深浅色切换组件在 `src/components/`。阅读器可订阅[博客 RSS](https://ethanyu-dev.github.io/feed.xml)。
