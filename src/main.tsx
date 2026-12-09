import { createRoot, hydrateRoot } from 'react-dom/client'
import { loadArticle, loadArticleMeta } from 'virtual:blog-content'
import App, { entryAt } from './App'
import { pagePath } from './paths'
import './style.css'

async function start() {
  const root = document.getElementById('root')!
  const path = pagePath(window.location.pathname)
  const entry = entryAt(path)
  const isHydrating = root.hasChildNodes()
  let app = <App path={path} />
  if (entry) {
    if (isHydrating) {
      const [{ default: Reader }, meta] = await Promise.all([
        import('./Article'),
        loadArticleMeta(entry.kind, entry.slug),
      ])
      const existingHtml = root.querySelector('.prose')?.innerHTML ?? ''
      app = <App path={path} Reader={Reader} article={{ html: existingHtml, ...meta }} />
    } else {
      const [{ default: Reader }, article] = await Promise.all([
        import('./Article'),
        loadArticle(entry.kind, entry.slug),
      ])
      app = <App path={path} Reader={Reader} article={article} />
    }
  }
  if (isHydrating) hydrateRoot(root, app)
  else createRoot(root).render(app)
}

void start()
