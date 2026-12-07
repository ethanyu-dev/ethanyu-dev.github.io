declare module 'virtual:blog-content' {
  export const entries: import('./types').Entry[]
  export const imageDimensions: Record<string, { width: number; height: number }>
  export function loadBody(kind: import('./types').EntryKind, slug: string): Promise<string>
}
