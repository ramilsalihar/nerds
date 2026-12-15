// Serves /p/:id and /demo-day/:id[/results] (via the rewrites in vercel.json).
// Returns the normal SPA shell with Open Graph / Twitter meta tags injected,
// so link previews on X, LinkedIn, Telegram, WhatsApp, etc. show the project
// or event instead of a bare "nerds". Humans get the same HTML; React Router
// then renders the page.

import {
  eventLine,
  fetchDemoDaySummary,
  listNames,
  STATUS_LABEL,
  type DemoDayShareSummary,
} from './_lib/demoDayShare.js'
import { fetchShareSummary, SHOW_RANK_UP_TO, truncate, type ShareSummary } from './_lib/share.js'

export const config = { runtime: 'edge' }

const SITE_NAME = 'nerds'

let shellPromise: Promise<string> | null = null

function loadShell(origin: string): Promise<string> {
  shellPromise ??= fetch(`${origin}/index.html`)
    .then((res) => {
      if (!res.ok) throw new Error(`index.html: ${res.status}`)
      return res.text()
    })
    .catch((err) => {
      shellPromise = null
      throw err
    })
  return shellPromise
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function headline(project: ShareSummary): string {
  const by = project.student ? ` — by ${project.student.name}` : ''
  return `${project.title}${by}`
}

function descriptionFor(project: ShareSummary): string {
  const prefix =
    project.rank <= SHOW_RANK_UP_TO ? `#${project.rank} on the nerds leaderboard. ` : ''
  return truncate(`${prefix}${project.description}`, 180)
}

function metaTags(tags: Record<string, string>): string {
  return Object.entries(tags)
    .map(([key, content]) => {
      const attr = key.startsWith('og:') ? 'property' : 'name'
      return `<meta ${attr}="${key}" content="${escapeHtml(content)}" />`
    })
    .join('\n    ')
}

interface Preview {
  found: boolean
  pageUrl: string
  title: string
  description: string
  image: string
  imageAlt: string
}

async function projectPreview(origin: string, id: string): Promise<Preview> {
  const project = id ? await fetchShareSummary(id) : null
  const version = project ? new Date(project.updatedAt).getTime() : 0
  return {
    found: !!project,
    pageUrl: `${origin}/p/${encodeURIComponent(id)}`,
    title: project ? headline(project) : `${SITE_NAME} — student projects`,
    description: project ? descriptionFor(project) : 'Discover what students are building and cheer them on.',
    image: `${origin}/api/og?id=${encodeURIComponent(id)}&v=${version}`,
    imageAlt: project ? `Preview card for ${project.title}` : SITE_NAME,
  }
}

function demoDayDescription(demoDay: DemoDayShareSummary, results: boolean): string {
  const line = eventLine(demoDay)
  const w = demoDay.winners
  if (w && (w.jury.length || w.viewers.length)) {
    const parts = [
      w.jury.length ? `Jury's pick: ${listNames(w.jury.map((n) => truncate(n, 40)))}.` : '',
      w.viewers.length ? `Viewer's Choice: ${listNames(w.viewers.map((n) => truncate(n, 40)))}.` : '',
    ]
    return truncate(`${parts.filter(Boolean).join(' ')} ${line}`, 180)
  }
  if (results) return truncate(`Results soon. ${line}`, 180)
  const lead =
    demoDay.status === 'voting_open'
      ? 'Voting is open: scan the QR code in the room and like your favorite teams.'
      : demoDay.description ?? 'Students pitch what they built.'
  return truncate(`${line}. ${lead}`, 180)
}

async function demoDayPreview(origin: string, id: string, results: boolean): Promise<Preview> {
  const demoDay = id ? await fetchDemoDaySummary(id) : null
  const path = `/demo-day/${encodeURIComponent(id)}${results ? '/results' : ''}`
  const version = demoDay ? new Date(demoDay.updatedAt).getTime() : 0
  const status = demoDay ? STATUS_LABEL[demoDay.status] : ''
  return {
    found: !!demoDay,
    pageUrl: `${origin}${path}`,
    title: demoDay
      ? `${demoDay.title} — ${results && demoDay.status === 'results_published' ? 'Results' : status}`
      : `Demo Day — ${SITE_NAME}`,
    description: demoDay ? demoDayDescription(demoDay, results) : 'Students pitch what they built. Come and vote.',
    image: `${origin}/api/og?demoDay=${encodeURIComponent(id)}&v=${version}`,
    imageAlt: demoDay ? `Preview card for ${demoDay.title}` : `${SITE_NAME} Demo Day`,
  }
}

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const origin = url.origin
  const id = url.searchParams.get('id') ?? ''
  const kind = url.searchParams.get('kind')

  const [shell, preview] = await Promise.all([
    loadShell(origin),
    kind === 'demo-day' || kind === 'demo-day-results'
      ? demoDayPreview(origin, id, kind === 'demo-day-results')
      : projectPreview(origin, id),
  ])
  const { pageUrl, title, description, image } = preview

  const tags = metaTags({
    description,
    'og:type': 'website',
    'og:site_name': SITE_NAME,
    'og:url': pageUrl,
    'og:title': title,
    'og:description': description,
    'og:image': image,
    'og:image:width': '1200',
    'og:image:height': '630',
    'og:image:alt': preview.imageAlt,
    'twitter:card': 'summary_large_image',
    'twitter:title': title,
    'twitter:description': description,
    'twitter:image': image,
  })

  const html = shell
    .replace(/<title>.*?<\/title>/s, `<title>${escapeHtml(title)}</title>`)
    .replace('</head>', `    <link rel="canonical" href="${escapeHtml(pageUrl)}" />\n    ${tags}\n  </head>`)

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // A miss (backend asleep) is cached briefly so the next crawl retries soon.
      'Cache-Control': preview.found
        ? 'public, max-age=0, s-maxage=600, stale-while-revalidate=86400'
        : 'public, max-age=0, s-maxage=30',
    },
  })
}
