import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { withBasePath } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="site-footer shell">
      <div>
        <Link className="footer-brand" href="/">
          Ethan / log<span>_</span>
        </Link>
        <p>保持好奇，持续记录。</p>
      </div>
      <div className="footer-right">
        <div>
          <a href={withBasePath("/feed.xml")}>
            RSS <ArrowUpRight size={12} />
          </a>
        </div>
        <span className="mono">
          © {new Date().getFullYear()} Ethan · Written with care.
        </span>
      </div>
    </footer>
  );
}
