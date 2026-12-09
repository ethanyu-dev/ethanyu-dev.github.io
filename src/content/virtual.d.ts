declare module 'virtual:blog-content' {
  export const entries: import('./types').Entry[]
  export function loadArticleMeta(
    kind: import('./types').EntryKind,
    slug: string,
  ): Promise<import('./types').ArticleMeta>
  export function loadArticle(
    kind: import('./types').EntryKind,
    slug: string,
  ): Promise<import('./types').CompiledArticle>
}
