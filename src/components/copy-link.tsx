"use client";

import { useState } from "react";
import { Check, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** 复制失败时展示可手动选择的地址，不弹出原生阻塞式对话框。 */
export function CopyLink() {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [url, setUrl] = useState("");
  async function copy() {
    setUrl(window.location.href);
    try {
      await navigator.clipboard.writeText(window.location.href);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }
  return (
    <div className="copy-link">
      <Button variant="outline" size="sm" onClick={copy}>
        {status === "copied" ? <Check size={14} /> : <Link2 size={14} />}
        {status === "copied" ? "链接已复制" : "复制文章链接"}
      </Button>
      <span className="sr-only" role="status">
        {status === "copied"
          ? "文章链接已复制"
          : status === "failed"
            ? "请手动复制下方链接"
            : ""}
      </span>
      {status === "failed" && (
        <input
          aria-label="文章链接，请手动复制"
          readOnly
          value={url}
          onFocus={(event) => event.target.select()}
        />
      )}
    </div>
  );
}
