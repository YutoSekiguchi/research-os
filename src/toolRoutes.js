import cfg from './config.js'

const names = new Map(cfg.apps.filter(([name]) => name !== cfg.name))
const safeParams = {
  'paper-radar': ['topic'],
  'project-dock': ['topic'],
  'pp-checker-replay': [],
  'presentation-coach': ['deck', 'script', 'transfer'],
  'paper-checker': ['set', 'transfer'],
}
export const hostedApp = 'https://yutosekiguchi.github.io'

export function resolveTool(href, base, installed) {
  try {
    const page = new URL(base)
    const url = new URL(href, page)
    if (url.origin !== page.origin || url.username || url.password || url.search) return null
    const slug = url.pathname.split('/')[1]
    if (!names.has(slug) || url.pathname !== '/' + slug + '/') return null
    if (installed) {
      if (page.hostname !== '127.0.0.1' || page.protocol !== 'http:' || !installed.has(slug)) return null
    } else if (page.origin !== hostedApp || !page.pathname.startsWith('/research-os/')) return null
    const args = new URLSearchParams(url.hash.slice(1))
    if (args.has('script') && (!args.has('deck') || args.get('script') !== '1' || args.has('transfer')))
      return null
    for (const [key, value] of args) {
      if (
        !safeParams[slug]?.includes(key) ||
        !value ||
        value.length > 200 ||
        args.getAll(key).length !== 1
      )
        return null
    }
    const original = url.href
    if (installed) url.search = '?workspace=1'
    return {
      slug,
      title: names.get(slug),
      src: url.href,
      href: original,
      transfer: args.has('transfer'),
    }
  } catch {
    return null
  }
}

export function canLoadTool(req, installed) {
  const name = req.url.split('/')[1]
  return (
    req.method === 'GET' &&
    names.has(name) &&
    installed.includes(name) &&
    req.url === '/' + name + '/?workspace=1' &&
    (!req.headers['sec-fetch-dest'] || req.headers['sec-fetch-dest'] === 'iframe') &&
    (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin')
  )
}
