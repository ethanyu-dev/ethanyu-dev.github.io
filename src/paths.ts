const base = import.meta.env.BASE_URL.replace(/\/$/, '')

export function href(path: string) {
  return base + path
}

export function tagPath(tag: string) {
  return '/tags/' + encodeURIComponent(tag) + '/'
}

export function pagePath(pathname: string) {
  const path = base && (pathname === base || pathname.startsWith(base + '/'))
    ? pathname.slice(base.length)
    : pathname
  return (path || '/').replace(/\/index\.html$/, '/')
}
