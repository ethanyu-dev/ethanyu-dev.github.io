import { createRoot, hydrateRoot } from 'react-dom/client'
import { loadBody } from 'virtual:blog-content'
import App, { entryAt } from './App'
import { pagePath } from './paths'
import './style.css'

async function start() {
  const root = document.getElementById('root')!
  const path = pagePath(window.location.pathname)
  const entry = entryAt(path)
  let app = <App path={path} />
  if (entry) {
    const [{ default: Reader }, body] = await Promise.all([
      import('./Article'),
      loadBody(entry.kind, entry.slug),
    ])
    app = <App path={path} Reader={Reader} body={body} />
  }
  if (root.hasChildNodes()) hydrateRoot(root, app)
  else createRoot(root).render(app)
}

void start()
