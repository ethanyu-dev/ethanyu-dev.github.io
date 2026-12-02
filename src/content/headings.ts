import { toString } from 'mdast-util-to-string'
import type { Root } from 'mdast'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { visit } from 'unist-util-visit'

const parser = unified().use(remarkParse).use(remarkGfm)

function outline(tree: Root) {
  const headings: { id: string; title: string }[] = []
  visit(tree, 'heading', (heading) => {
    if (heading.depth !== 2) return
    const id = `section-${headings.length + 1}`
    headings.push({ id, title: toString(heading) })
    heading.data ??= {}
    heading.data.hProperties = { ...heading.data.hProperties, id }
  })
  return headings
}

export function getTableOfContents(markdown: string) {
  return outline(parser.parse(markdown))
}

export function remarkHeadingIds() {
  return (tree: Root) => { outline(tree) }
}
