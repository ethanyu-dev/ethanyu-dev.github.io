import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="shell not-found">
      <span className="eyebrow">404 / NOTE NOT FOUND</span>
      <h1>
        这页还没有
        <br />
        <span className="accent-text">被写下来。</span>
      </h1>
      <p>链接可能已经变更，回到首页继续翻翻吧。</p>
      <Button asChild>
        <Link href="/">
          <ArrowLeft size={15} /> 返回首页
        </Link>
      </Button>
    </div>
  );
}
