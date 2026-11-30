import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import type { Element, ElementContent } from "hast";
import { CodeBlock } from "@/components/code-block";
import { withBasePath } from "@/lib/site";

// 以二级标题顺序作为锚点，支持中文标题和重复标题。
const HEADING_PATTERN = /^## (.+)$/gm;
const FENCE_PATTERN = /^(`{3,}|~{3,}).*$/;

/** 遍历高亮后的节点，复制时只拼接文本，保留缩进和末尾换行。 */
function codeText(node: Element | ElementContent): string {
  if (node.type === "text") return node.value;
  return node.type === "element" ? node.children.map(codeText).join("") : "";
}

/** 提取正文目录，跳过围栏代码中的 Markdown 示例标题。 */
export function getTableOfContents(body: string) {
  let fence: string | null = null;
  const lines = body.split("\n").filter((line) => {
    const match = line.match(FENCE_PATTERN);
    if (match) {
      if (!fence) fence = match[1];
      else if (match[1][0] === fence[0] && match[1].length >= fence.length)
        fence = null;
      return false;
    }
    return !fence;
  });
  return [...lines.join("\n").matchAll(HEADING_PATTERN)].map(
    (match, index) => ({
      title: match[1].replace(/[*`]/g, ""),
      id: `section-${index + 1}`,
    }),
  );
}

export function Markdown({ body }: { body: string }) {
  let headingIndex = 0;
  return (
    <div className="prose">
      <ReactMarkdown
        urlTransform={(url) => withBasePath(defaultUrlTransform(url))}
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: false, plainText: ["text", "txt"] }]]}
        components={{
          pre: ({ node, children }) => {
            const code = node?.children.find(
              (child): child is Element => child.type === "element" && child.tagName === "code",
            );
            const classes = code?.properties.className;
            const languageClass = Array.isArray(classes)
              ? classes.find((value) => String(value).startsWith("language-"))
              : undefined;
            const language = languageClass ? String(languageClass).slice("language-".length) : "";
            return <CodeBlock code={code ? codeText(code) : ""} language={language}>{children}</CodeBlock>;
          },
          h2: ({ children }) => (
            <h2 id={`section-${++headingIndex}`}>{children}</h2>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              {...(href?.startsWith("https://") || href?.startsWith("http://")
                ? { target: "_blank", rel: "noopener noreferrer" }
                : {})}
            >
              {children}
            </a>
          ),
          table: ({ children }) => (
            <div className="table-scroll">
              <table>{children}</table>
            </div>
          ),
          img: ({ alt, src }) => (
            <img alt={alt || ""} src={src} loading="lazy" />
          ),
        }}
      >
        {body}
      </ReactMarkdown>
    </div>
  );
}
