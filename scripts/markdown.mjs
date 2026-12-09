import { toString as mdastToString } from "mdast-util-to-string";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { visit } from "unist-util-visit";

const safeProtocol = /^(https?|ircs?|mailto|xmpp)$/i;
const IMAGE_SIZES = "(max-width: 860px) 100vw, 720px";

const languageNames = {
  js: "JavaScript", javascript: "JavaScript", jsx: "JSX",
  ts: "TypeScript", typescript: "TypeScript", tsx: "TSX",
  rust: "Rust", bash: "Bash", shell: "Shell", sh: "Shell", shellscript: "Shell",
  html: "HTML", xml: "XML", css: "CSS", json: "JSON", yaml: "YAML", yml: "YAML",
  md: "Markdown", markdown: "Markdown", py: "Python", python: "Python",
  text: "TEXT", txt: "TEXT",
};

const languageDots = {
  ts: "#2563eb", typescript: "#2563eb", tsx: "#2563eb",
  js: "#d97706", javascript: "#d97706", jsx: "#d97706",
  json: "#0d9488", yaml: "#0d9488", yml: "#0d9488",
  rust: "#c2410c",
  bash: "#16a34a", shell: "#16a34a", sh: "#16a34a", shellscript: "#16a34a",
  html: "#7c3aed", xml: "#7c3aed", css: "#7c3aed",
  py: "#2563eb", python: "#2563eb",
};

const voidElements = new Set([
  "area", "base", "br", "col", "embed", "hr", "img",
  "input", "link", "meta", "param", "source", "track", "wbr",
]);

const attrNameMap = {
  className: "class",
  htmlFor: "for",
  tabIndex: "tabindex",
  ariaDescribedBy: "aria-describedby",
  ariaLabelledBy: "aria-labelledby",
  colSpan: "colspan",
  rowSpan: "rowspan",
  readOnly: "readonly",
  srcSet: "srcset",
};

export function defaultUrlTransform(value) {
  const colon = value.indexOf(":");
  const questionMark = value.indexOf("?");
  const numberSign = value.indexOf("#");
  const slash = value.indexOf("/");

  if (
    colon === -1 ||
    (slash !== -1 && colon > slash) ||
    (questionMark !== -1 && colon > questionMark) ||
    (numberSign !== -1 && colon > numberSign) ||
    safeProtocol.test(value.slice(0, colon))
  ) {
    return value;
  }

  return "";
}

function assetUrl(input, baseUrl) {
  const url = defaultUrlTransform(String(input ?? ""));
  const prefix = baseUrl.replace(/\/$/, "");
  return url.startsWith("/") && !url.startsWith("//") ? `${prefix}${url}` : url;
}

function formatSrcSet(variants, baseUrl) {
  return variants.map((variant) => `${assetUrl(variant.src, baseUrl)} ${variant.width}w`).join(", ");
}

function buildResponsiveImageNode(rawSrc, alt, ctx, extraProps = {}) {
  const manifest = ctx.imageManifest[rawSrc];
  const fallbackSrc = manifest ? assetUrl(manifest.src, ctx.baseUrl) : assetUrl(rawSrc, ctx.baseUrl);
  const imgNode = el("img", {
    ...extraProps,
    src: fallbackSrc,
    alt,
    ...(manifest ? { width: String(manifest.width), height: String(manifest.height) } : {}),
    loading: "lazy",
    decoding: "async",
  });
  const hasVariants = Boolean(manifest && (manifest.avif.length > 0 || manifest.webp.length > 0));
  if (!hasVariants) return imgNode;

  const pictureChildren = [];
  if (manifest.avif.length > 0) {
    pictureChildren.push(
      el("source", {
        type: "image/avif",
        srcSet: formatSrcSet(manifest.avif, ctx.baseUrl),
        sizes: IMAGE_SIZES,
      }),
    );
  }
  if (manifest.webp.length > 0) {
    pictureChildren.push(
      el("source", {
        type: "image/webp",
        srcSet: formatSrcSet(manifest.webp, ctx.baseUrl),
        sizes: IMAGE_SIZES,
      }),
    );
  }
  pictureChildren.push(imgNode);
  return el("picture", {}, pictureChildren);
}

function escapeText(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function el(tagName, properties = {}, children = []) {
  return { type: "element", tagName, properties, children };
}

function text(value) {
  return { type: "text", value: String(value) };
}

function svgIcon(className, size, innerNodes, extraProps = {}) {
  return el(
    "svg",
    {
      xmlns: "http://www.w3.org/2000/svg",
      width: String(size),
      height: String(size),
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      className,
      ...extraProps,
    },
    innerNodes,
  );
}

function wrapTextIcon() {
  return svgIcon(
    "lucide lucide-wrap-text",
    13.5,
    [
      el("line", { x1: "3", x2: "21", y1: "6", y2: "6" }),
      el("path", { d: "M3 12h15a3 3 0 1 1 0 6h-4" }),
      el("polyline", { points: "16 16 14 18 16 20" }),
      el("line", { x1: "3", x2: "10", y1: "18", y2: "18" }),
    ],
    { "aria-hidden": "true" },
  );
}

function copyIcon() {
  return svgIcon(
    "lucide lucide-copy",
    13.5,
    [
      el("rect", { width: "14", height: "14", x: "8", y: "8", rx: "2", ry: "2" }),
      el("path", { d: "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" }),
    ],
    { "aria-hidden": "true" },
  );
}

function zoomInIcon() {
  return svgIcon("lucide lucide-zoom-in", 13, [
    el("circle", { cx: "11", cy: "11", r: "8" }),
    el("line", { x1: "21", x2: "16.65", y1: "21", y2: "16.65" }),
    el("line", { x1: "11", x2: "11", y1: "8", y2: "14" }),
    el("line", { x1: "8", x2: "14", y1: "11", y2: "11" }),
  ]);
}

function hastText(node) {
  if (!node) return "";
  if (node.type === "text") return node.value;
  return node.type === "element" ? (node.children || []).map(hastText).join("") : "";
}

function getStandaloneImage(node) {
  if (!node?.children?.length) return null;
  const meaningful = node.children.filter(
    (child) => !(child.type === "text" && child.value.trim() === ""),
  );
  if (meaningful.length === 1 && meaningful[0].type === "element" && meaningful[0].tagName === "img") {
    return meaningful[0];
  }
  return null;
}

function transformNode(node, ctx) {
  if (!node || typeof node !== "object") return node;
  if (node.type === "root") {
    return {
      ...node,
      children: (node.children || []).map((child) => transformNode(child, ctx)),
    };
  }
  if (node.type !== "element") return node;

  const props = { ...(node.properties || {}) };

  if (node.tagName === "pre") {
    const code = (node.children || []).find(
      (child) => child.type === "element" && child.tagName === "code",
    );
    const classes = code?.properties?.className;
    const languageClass = Array.isArray(classes)
      ? classes.find((name) => String(name).startsWith("language-"))
      : undefined;
    const language = String(languageClass ?? "").replace(/^language-/, "").toLowerCase();
    const label = languageNames[language] || (language ? language.toUpperCase() : "TEXT");
    const dotColor = languageDots[language];
    const dotProps = { className: "code-lang-dot", "aria-hidden": "true" };
    if (dotColor) dotProps.style = `background:${dotColor}`;

    const preChildren = (node.children || []).map((child) => transformNode(child, ctx));
    return el("div", { className: "code-block", "data-wrapped": "false" }, [
      el("div", { className: "code-toolbar" }, [
        el("span", { className: "code-language" }, [
          el("i", dotProps),
          el("span", {}, [text(label)]),
        ]),
        el("div", { className: "code-actions" }, [
          el(
            "button",
            {
              type: "button",
              className: "code-action-btn",
              "data-code-action": "wrap",
              "aria-pressed": "false",
            },
            [wrapTextIcon(), el("span", {}, [text("换行")])],
          ),
          el(
            "button",
            {
              type: "button",
              className: "code-action-btn",
              "data-code-action": "copy",
              "aria-label": `复制 ${label} 代码`,
            },
            [copyIcon(), el("span", {}, [text("复制")])],
          ),
        ]),
      ]),
      el(
        "div",
        {
          className: "code-pre-wrap",
          "data-overflow-left": "false",
          "data-overflow-right": "false",
        },
        [
          el(
            "pre",
            { tabIndex: "0", role: "region", "aria-label": `${label} 代码` },
            preChildren,
          ),
        ],
      ),
      el("span", { role: "status", className: "prose-visually-hidden" }),
    ]);
  }

  if (node.tagName === "p") {
    const imgNode = getStandaloneImage(node);
    if (imgNode) {
      const rawSrc = String(imgNode.properties?.src ?? "");
      const alt = String(imgNode.properties?.alt ?? "");
      const manifest = ctx.imageManifest[rawSrc];
      const src = manifest ? assetUrl(manifest.src, ctx.baseUrl) : assetUrl(rawSrc, ctx.baseUrl);
      const index = ctx.images.findIndex((item) => item.src === src && item.alt === alt);
      const resolvedIndex = index >= 0 ? index : ctx.images.findIndex((item) => item.src === src);
      const triggerProps = {
        type: "button",
        className: "prose-figure-trigger",
        ...(resolvedIndex >= 0 ? { "data-lightbox-index": String(resolvedIndex) } : {}),
        "aria-label": alt ? `放大查看图片：${alt}` : "放大查看图片",
      };
      const figureChildren = [
        el("button", triggerProps, [
          buildResponsiveImageNode(rawSrc, alt, ctx),
          el("span", { className: "prose-figure-hint", "aria-hidden": "true" }, [
            zoomInIcon(),
            el("span", {}, [text("查看大图")]),
          ]),
        ]),
      ];
      if (alt) {
        figureChildren.push(el("figcaption", { className: "prose-figcaption" }, [text(alt)]));
      }
      return el("figure", { className: "prose-figure" }, figureChildren);
    }
  }

  if (node.tagName === "img") {
    const rawSrc = String(props.src ?? "");
    const alt = String(props.alt ?? "");
    return buildResponsiveImageNode(rawSrc, alt, ctx, props);
  }

  if (node.tagName === "a") {
    if (props.href !== undefined) {
      const href = assetUrl(props.href, ctx.baseUrl);
      props.href = href;
      if (/^https?:\/\//i.test(href)) {
        props.target = "_blank";
        props.rel = "noopener noreferrer";
      }
    }
    return el(
      "a",
      props,
      (node.children || []).map((child) => transformNode(child, ctx)),
    );
  }

  if (node.tagName === "h2" || node.tagName === "h3") {
    const headingText = hastText(node).replace(/\s+/g, " ").trim();
    const children = (node.children || []).map((child) => transformNode(child, ctx));
    const id = props.id ? String(props.id) : "";
    if (id) {
      const ariaLabel =
        node.tagName === "h2"
          ? headingText
            ? `定位到章节：${headingText}`
            : "定位到此章节"
          : headingText
            ? `定位到小节：${headingText}`
            : "定位到此小节";
      children.push(
        el(
          "a",
          {
            className: "heading-anchor",
            href: `#${id}`,
            "aria-label": ariaLabel,
          },
          [el("span", { "aria-hidden": "true" }, [text("#")])],
        ),
      );
    }
    return el(node.tagName, props, children);
  }

  if (node.tagName === "table") {
    const children = (node.children || []).map((child) => transformNode(child, ctx));
    return el(
      "div",
      {
        className: "table-wrap",
        "data-overflow-left": "false",
        "data-overflow-right": "false",
      },
      [el("div", { className: "table-scroll" }, [el("table", props, children)])],
    );
  }

  if (node.tagName === "th" || node.tagName === "td") {
    if (typeof props.align === "string" && props.align) {
      const alignStyle = `text-align:${props.align}`;
      props.style = props.style ? `${props.style};${alignStyle}` : alignStyle;
      delete props.align;
    }
    return el(
      node.tagName,
      props,
      (node.children || []).map((child) => transformNode(child, ctx)),
    );
  }

  if (typeof props.href === "string") {
    props.href = assetUrl(props.href, ctx.baseUrl);
  }
  if (typeof props.src === "string") {
    props.src = assetUrl(props.src, ctx.baseUrl);
  }

  return el(
    node.tagName,
    props,
    (node.children || []).map((child) => transformNode(child, ctx)),
  );
}

function toHtmlAttrName(key) {
  if (attrNameMap[key]) return attrNameMap[key];
  if (key.startsWith("aria") && key.length > 4 && key[4] >= "A" && key[4] <= "Z") {
    return key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);
  }
  if (key.startsWith("data") && key.length > 4 && key[4] >= "A" && key[4] <= "Z") {
    return key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);
  }
  return key;
}

function serializeProperties(properties) {
  if (!properties) return "";
  let out = "";
  for (const [rawKey, rawValue] of Object.entries(properties)) {
    if (rawValue === undefined || rawValue === null || rawValue === false) continue;
    const key = toHtmlAttrName(rawKey);
    if (rawValue === true) {
      out += ` ${key}`;
      continue;
    }
    const value = Array.isArray(rawValue) ? rawValue.join(" ") : String(rawValue);
    out += ` ${key}="${escapeAttr(value)}"`;
  }
  return out;
}

function serializeHast(node) {
  if (!node) return "";
  if (node.type === "root") {
    return (node.children || []).map(serializeHast).join("");
  }
  if (node.type === "text") {
    return escapeText(node.value);
  }
  if (node.type !== "element") return "";
  const attrs = serializeProperties(node.properties);
  if (voidElements.has(node.tagName)) {
    return `<${node.tagName}${attrs}>`;
  }
  const inner = (node.children || []).map(serializeHast).join("");
  return `<${node.tagName}${attrs}>${inner}</${node.tagName}>`;
}

export function compileMarkdown(markdown, { baseUrl = "/", imageManifest = {} } = {}) {
  const toc = [];
  const images = [];

  const remarkExtractMetadata = () => (tree) => {
    let h2Count = 0;
    let h3Count = 0;
    visit(tree, (node) => {
      if (node.type === "heading" && (node.depth === 2 || node.depth === 3)) {
        let id;
        if (node.depth === 2) {
          h2Count += 1;
          h3Count = 0;
          id = `section-${h2Count}`;
        } else {
          h3Count += 1;
          id = `section-${h2Count}-${h3Count}`;
        }
        toc.push({ id, title: mdastToString(node), depth: node.depth });
        node.data ??= {};
        node.data.hProperties = { ...node.data.hProperties, id };
      } else if (node.type === "image" && typeof node.url === "string" && node.url.trim()) {
        const rawSrc = node.url.trim();
        const manifest = imageManifest[rawSrc];
        const src = manifest ? assetUrl(manifest.src, baseUrl) : assetUrl(rawSrc, baseUrl);
        const fullSrc = manifest ? assetUrl(manifest.fullSrc, baseUrl) : src;
        images.push({ src, fullSrc, alt: node.alt ?? "" });
      }
    });
  };

  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkExtractMetadata)
    .use(remarkRehype, { footnoteLabel: "脚注", footnoteBackLabel: "返回正文" })
    .use(rehypeHighlight, { plainText: ["text", "txt"] });

  const hast = processor.runSync(processor.parse(markdown));
  const transformed = transformNode(hast, { baseUrl, imageManifest, images });
  const html = serializeHast(transformed);

  return { html, toc, images };
}
