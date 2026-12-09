declare module 'virtual:blog-content' {
  export interface ResponsiveImageVariant {
    width: number
    src: string
  }

  export interface ImageManifestEntry {
    width: number
    height: number
    src: string
    fullSrc: string
    avif: ResponsiveImageVariant[]
    webp: ResponsiveImageVariant[]
  }

  export const entries: import('./types').Entry[]
  export const imageManifest: Record<string, ImageManifestEntry>
  export function loadBody(kind: import('./types').EntryKind, slug: string): Promise<string>
}
