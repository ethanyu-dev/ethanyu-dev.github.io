declare module 'virtual:blog-content' {
  export const entries: import('./types').Entry[]
  export function loadBody(kind: import('./types').EntryKind, slug: string): Promise<string>
}
