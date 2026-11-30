"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, WrapText } from "lucide-react";
import { Button } from "@/components/ui/button";

// 成功反馈短暂保留，避免按钮长期停留在已复制状态。
const COPY_FEEDBACK_MS = 2000;
const LANGUAGE_LABELS: Record<string, string> = {
  js: "JavaScript", javascript: "JavaScript", jsx: "JSX",
  ts: "TypeScript", typescript: "TypeScript", tsx: "TSX",
  bash: "Bash", sh: "Shell", shell: "Shell", shellscript: "Shell",
  json: "JSON", css: "CSS", html: "HTML", xml: "XML",
  md: "Markdown", markdown: "Markdown", yaml: "YAML", yml: "YAML",
  python: "Python", py: "Python", text: "纯文本", txt: "纯文本",
};

/** 高亮结果由服务端传入；客户端仅负责复制和换行，不加载语法解析器。 */
type CodeBlockProps = {
  /** 不含高亮标签的原始文本，保留缩进与换行用于复制。 */
  code: string;
  /** Markdown 围栏声明的语言，未声明时显示纯文本。 */
  language: string;
  /** 服务端生成的安全 React 节点，不使用原始 HTML 注入。 */
  children: ReactNode;
};

/** 统一代码块工具栏、键盘滚动与复制反馈。 */
export function CodeBlock({ code, language, children }: CodeBlockProps) {
  const [wrapped, setWrapped] = useState(false);
  const [status, setStatus] = useState<"idle" | "copying" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const label = LANGUAGE_LABELS[language] || language || "纯文本";

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  /** 剪贴板权限不足时给出就地提示，保留原始文本供手动选择。 */
  async function copy() {
    if (timer.current) clearTimeout(timer.current);
    setStatus("copying");
    try {
      await navigator.clipboard.writeText(code);
      setStatus("copied");
      timer.current = setTimeout(() => setStatus("idle"), COPY_FEEDBACK_MS);
    } catch {
      setStatus("failed");
    }
  }

  return (
    <div className="code-block" data-wrapped={wrapped}>
      <div className="code-toolbar">
        <span className="code-language">{label}</span>
        <div className="code-actions">
          <Button type="button" variant="ghost" size="sm" aria-pressed={wrapped}
            aria-label="自动换行" onClick={() => setWrapped(!wrapped)}>
            <WrapText size={14} aria-hidden="true" />换行
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={copy}
            disabled={status === "copying"} aria-label={`复制 ${label} 代码`}>
            {status === "copied" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            {status === "copied" ? "已复制" : status === "copying" ? "复制中" : "复制"}
          </Button>
        </div>
      </div>
      <pre tabIndex={0} role="region" aria-label={`${label} 代码，可滚动查看`}>{children}</pre>
      <span role="status" className={status === "failed" ? "code-feedback" : "sr-only"}>
        {status === "copied" ? "代码已复制" : status === "failed" ? "复制失败，请选择代码后手动复制。" : ""}
      </span>
    </div>
  );
}
