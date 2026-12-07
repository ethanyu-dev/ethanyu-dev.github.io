import { toString } from 'mdast-util-to-string'
import type { Root } from 'mdast'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { visit } from 'unist-util-visit'

const parser = unified().use(remarkParse).use(remarkGfm)

export interface TocHeading {
  id: string
  title: string
  depth: 2 | 3
}

export interface ArticleImage {
  rawSrc: string
  alt: string
}

function outline(tree: Root): TocHeading[] {
  const headings: TocHeading[] = []
  let h2Count = 0
  let h3Count = 0
  visit(tree, 'heading', (heading) => {
    if (heading.depth !== 2 && heading.depth !== 3) return
    let id: string
    if (heading.depth === 2) {
      h2Count += 1
      h3Count = 0
      id = `section-${h2Count}`
    } else {
      h3Count += 1
      id = `section-${h2Count}-${h3Count}`
    }
    headings.push({ id, title: toString(heading), depth: heading.depth })
    heading.data ??= {}
    heading.data.hProperties = { ...heading.data.hProperties, id }
  })
  return headings
}

export function getTableOfContents(markdown: string): TocHeading[] {
  return outline(parser.parse(markdown))
}

export function extractMarkdownImages(markdown: string): ArticleImage[] {
  const images: ArticleImage[] = []
  visit(parser.parse(markdown), 'image', (image) => {
    if (typeof image.url === 'string' && image.url.trim()) {
      images.push({ rawSrc: image.url, alt: image.alt ?? '' })
    }
  })
  return images
}

export function remarkHeadingIds() {
  return (tree: Root) => { outline(tree) }
}
