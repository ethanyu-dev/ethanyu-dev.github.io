import { entries } from 'virtual:blog-content'
import type { Entry, EntryKind } from './types'

export { entries }
export type { Entry, EntryKind } from './types'

export const posts = entries.filter((entry) => entry.kind === 'posts')
export const notes = entries.filter((entry) => entry.kind === 'notes')

const tagCounts = new Map<string, number>()
for (const entry of entries) {
  for (const tag of new Set(entry.tags)) {
    tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
  }
}

export const tags = Array.from(tagCounts, ([name, count]) => ({ name, count }))
  .sort((a, b) => b.count - a.count)

export function getEntry(kind: EntryKind, slug: string) {
  return entries.find((entry) => entry.kind === kind && entry.slug === slug)
}

export function entryUrl(entry: Pick<Entry, 'kind' | 'slug'>) {
  return `/${entry.kind}/${entry.slug}/`
}
