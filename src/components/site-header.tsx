"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowUpRight, Menu, Moon, Sun, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { withBasePath } from "@/lib/site";

const LINKS = [
  { href: "/", label: "文章" },
  { href: "/notes", label: "短笔记" },
  { href: "/archive", label: "归档" },
];
const THEME_KEY = "ethan-log-theme";

/** 导航在移动端折叠，主题偏好持久化；存储不可用时仍可切换。 */
export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(document.documentElement.dataset.theme === "dark");
  }, []);
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    try {
      localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {
      /* 隐私模式不阻断界面切换。 */
    }
  }
  return (
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="brand" aria-label="Ethan log 首页">
          <span className="brand-mark">
            e<span>_</span>
          </span>
          <span>
            Ethan <span className="brand-slash">/</span>{" "}
            <span className="brand-log">log</span>
          </span>
        </Link>
        <nav
          className={open ? "main-nav is-open" : "main-nav"}
          aria-label="主导航"
          id="main-navigation"
        >
          {LINKS.map((link) => {
            const active =
              link.href === "/"
                ? pathname === "/" ||
                  pathname.startsWith("/posts/") ||
                  pathname.startsWith("/tags/")
                : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setOpen(false)}
              >
                {link.label}
                {active && <span className="nav-dot" />}
              </Link>
            );
          })}
        </nav>
        <div className="header-actions">
          <a className="rss-link" href={withBasePath("/feed.xml")}>
            RSS <ArrowUpRight size={13} />
          </a>
          <span className="header-divider" />
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={dark ? "切换浅色主题" : "切换深色主题"}
          >
            {dark ? <Sun size={17} /> : <Moon size={17} />}
          </Button>
          <Button
            className="menu-toggle"
            variant="ghost"
            size="icon"
            aria-label={open ? "关闭导航" : "打开导航"}
            aria-expanded={open}
            aria-controls="main-navigation"
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </Button>
        </div>
      </div>
    </header>
  );
}
