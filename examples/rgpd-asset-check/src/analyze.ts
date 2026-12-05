// Del HTML a los resultados de las dos herramientas. Todo es determinista: mismo HTML y misma URL → mismo
// resultado, con listas en orden estable.
import { FIX_BY_CATEGORY, RISK_SCALE, findProvider, type Category, type Risk } from './catalog.js'
import { CONDITION_TEXT, extractResources, type Condition, type Loading, type Resource, type ResourceKind } from './extract.js'
import { fetchPage, type FetchedPage, type FetchOptions } from './fetch-page.js'
import { normalizeHost } from './net-guard.js'

export const SCOPE =
  'Only the HTML of the page was analyzed. JavaScript was not executed and external CSS files were not downloaded, ' +
  'so resources added later by scripts or stylesheets (and anything behind a login or a cookie banner) are not ' +
  'visible here. An empty result does not prove that no third party is contacted.'

export const DISCLAIMER = 'Indicative technical check based on a fixed catalog; it is not legal advice.'

const LOADING_ORDER: Record<Loading, number> = { page_load: 0, conditional: 1, unconfirmed: 2 }
const RISK_ORDER: Record<Risk, number> = { high: 0, medium: 1, low: 2, unknown: 3 }
const MAX_EXAMPLE = 120

/**
 * ¿Es del propio sitio? Mismo host, o subdominio del host de la página sin «www.». Ejemplo: en www.example.com,
 * static.example.com cuenta como propio. Todo lo demás es externo (recibe la IP del visitante), aunque pueda ser
 * del mismo dueño: eso no se puede saber solo con el HTML.
 */
export function isFirstParty(host: string, pageHost: string): boolean {
  const base = pageHost.startsWith('www.') ? pageHost.slice(4) : pageHost
  return host === pageHost || host === base || host.endsWith(`.${base}`)
}

const best = (a: Loading, b: Loading): Loading => (LOADING_ORDER[a] <= LOADING_ORDER[b] ? a : b)
const sortedUnique = <T extends string>(xs: Iterable<T>): T[] => [...new Set(xs)].sort()
const shorten = (u: string) => (u.length > MAX_EXAMPLE ? `${u.slice(0, MAX_EXAMPLE - 1)}…` : u)

export interface PageAnalysis {
  url: string
  finalUrl: string
  pageHost: string
  /** Recursos externos (de otros hosts). */
  external: Resource[]
  truncated: boolean
}

/** Analiza un HTML ya descargado. */
export function analyzeHtml(html: string, url: string, finalUrl: string = url): PageAnalysis {
  const pageHost = normalizeHost(new URL(finalUrl).hostname)
  const { resources, truncated } = extractResources(html, finalUrl)
  return { url, finalUrl, pageHost, external: resources.filter((r) => !isFirstParty(r.host, pageHost)), truncated }
}

interface HostGroup {
  host: string
  loading: Loading
  resources: Resource[]
}

function groupBy(resources: readonly Resource[], key: (r: Resource) => string): Map<string, Resource[]> {
  const m = new Map<string, Resource[]>()
  for (const r of resources) {
    const k = key(r)
    const list = m.get(k)
    if (list) list.push(r)
    else m.set(k, [r])
  }
  return m
}

function hostGroups(a: PageAnalysis): HostGroup[] {
  return [...groupBy(a.external, (r) => r.host)].map(([host, resources]) => ({
    host,
    resources,
    loading: resources.map((r) => r.loading).reduce(best),
  }))
}

const byLoadingThenHost = (x: { loading: Loading; host: string }, y: { loading: Loading; host: string }) =>
  LOADING_ORDER[x.loading] - LOADING_ORDER[y.loading] || (x.host < y.host ? -1 : x.host > y.host ? 1 : 0)

function conditionsOf(resources: readonly Resource[], loading: Loading): Condition[] {
  return sortedUnique(resources.filter((r) => r.loading === loading && r.condition).map((r) => r.condition as Condition))
}

function legend(codes: Iterable<Condition>): Partial<Record<Condition, string>> {
  const out: Partial<Record<Condition, string>> = {}
  for (const c of sortedUnique(codes)) out[c] = CONDITION_TEXT[c]
  return out
}

function countPhrase(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

// ---------------------------------------------------------------- quick_scan (gratis)

export interface QuickScanResult {
  url: string
  final_url: string
  /** Dominios externos que reciben la IP del visitante (al cargar la página o en ciertas condiciones). */
  external_domains: { domain: string; when: 'page_load' | 'conditional'; resources: number }[]
  /** Dominios que aparecen en la página pero cuya carga no se puede confirmar con el HTML. */
  unconfirmed_domains: { domain: string; reasons: Condition[] }[]
  summary: string
  conditions: Partial<Record<Condition, string>>
  scope: string
  truncated?: true
}

export function quickScanResult(a: PageAnalysis): QuickScanResult {
  const groups = hostGroups(a).sort(byLoadingThenHost)
  const confirmed = groups.filter((g) => g.loading !== 'unconfirmed')
  const unconfirmed = groups.filter((g) => g.loading === 'unconfirmed')
  const onLoad = confirmed.filter((g) => g.loading === 'page_load').length
  const conditional = confirmed.length - onLoad

  const usedConditions = [
    ...confirmed.flatMap((g) => (g.loading === 'conditional' ? conditionsOf(g.resources, 'conditional') : [])),
    ...unconfirmed.flatMap((g) => conditionsOf(g.resources, 'unconfirmed')),
  ]
  const parts: string[] = []
  if (confirmed.length === 0) {
    parts.push('No external domain found in the HTML that receives the visitor\'s IP.')
  } else {
    parts.push(
      `${countPhrase(onLoad, 'external domain receives', 'external domains receive')} the visitor's IP when the page loads` +
        (conditional > 0 ? `, and ${countPhrase(conditional, 'more', 'more')} only under certain conditions.` : '.'),
    )
  }
  if (unconfirmed.length > 0) {
    parts.push(`${countPhrase(unconfirmed.length, 'other domain is', 'other domains are')} mentioned but could not be confirmed from the HTML alone.`)
  }
  if (confirmed.length === 0) parts.push('This does not prove there are none: see "scope".')

  const out: QuickScanResult = {
    url: a.url,
    final_url: a.finalUrl,
    external_domains: confirmed.map((g) => ({
      domain: g.host,
      when: g.loading as 'page_load' | 'conditional',
      resources: g.resources.filter((r) => r.loading !== 'unconfirmed').length,
    })),
    unconfirmed_domains: unconfirmed.map((g) => ({ domain: g.host, reasons: conditionsOf(g.resources, 'unconfirmed') })),
    summary: parts.join(' '),
    conditions: legend(usedConditions),
    scope: SCOPE,
  }
  if (a.truncated) out.truncated = true
  return out
}

/** Resumen gratuito del informe de pago (para PAYMENT_REQUIRED): solo los recuentos. */
export function previewText(a: PageAnalysis): string {
  const q = quickScanResult(a)
  const onLoad = q.external_domains.filter((d) => d.when === 'page_load').length
  const conditional = q.external_domains.length - onLoad
  return (
    `Found ${countPhrase(onLoad, 'external domain', 'external domains')} that receive the visitor's IP when ${new URL(a.finalUrl).hostname} loads` +
    (conditional > 0 ? ` (${conditional} more under certain conditions)` : '') +
    '. The full report identifies the provider behind each one, its indicative GDPR risk and how to self-host or fix it.'
  )
}

// ---------------------------------------------------------------- full_report (pago)

export interface Finding {
  domain: string
  provider: string | null
  category: Category
  risk: Risk
  when: Loading
  conditions?: Condition[]
  resource_types: ResourceKind[]
  resources: number
  example: string
  why: string
}

export interface FullReport {
  url: string
  final_url: string
  summary: string
  risk_totals: Record<Risk, number>
  /** Lo que recibe la IP del visitante, ordenado por riesgo. */
  findings: Finding[]
  /** Lo que aparece en la página pero no se puede confirmar que se cargue. */
  unconfirmed: Finding[]
  how_to_fix: Partial<Record<Category, string>>
  conditions: Partial<Record<Condition, string>>
  risk_scale: string
  scope: string
  disclaimer: string
  truncated?: true
}

const UNCLASSIFIED_WHY = 'Not in the catalog: this tool cannot tell who operates this host or what it does. Check it manually.'

function findingsFor(resources: readonly Resource[]): Finding[] {
  // Unidad: host + proveedor (un mismo host puede servir dos cosas, p. ej. www.google.com/maps y /recaptcha).
  const tagged = resources.map((r) => ({ r, p: findProvider(r.host, new URL(r.url).pathname) }))
  const groups = new Map<string, typeof tagged>()
  for (const t of tagged) {
    const k = `${t.r.host}\u0000${t.p?.id ?? ''}`
    const list = groups.get(k)
    if (list) list.push(t)
    else groups.set(k, [t])
  }
  const out: Finding[] = []
  for (const list of groups.values()) {
    const first = list[0]
    if (!first) continue
    const p = first.p
    const rs = list.map((t) => t.r)
    const when = rs.map((r) => r.loading).reduce(best)
    const shown = rs.filter((r) => r.loading === when)
    const f: Finding = {
      domain: first.r.host,
      provider: p?.name ?? null,
      category: p?.category ?? 'unclassified',
      risk: p?.risk ?? 'unknown',
      when,
      resource_types: sortedUnique(rs.map((r) => r.kind)),
      resources: rs.length,
      example: shorten((shown[0] ?? first.r).url),
      why: p?.why ?? UNCLASSIFIED_WHY,
    }
    const conds = conditionsOf(rs, when)
    if (conds.length > 0) f.conditions = conds
    out.push(f)
  }
  return out.sort(
    (x, y) =>
      RISK_ORDER[x.risk] - RISK_ORDER[y.risk] ||
      LOADING_ORDER[x.when] - LOADING_ORDER[y.when] ||
      (x.domain < y.domain ? -1 : x.domain > y.domain ? 1 : 0) ||
      ((x.provider ?? '') < (y.provider ?? '') ? -1 : 1),
  )
}

export function fullReport(a: PageAnalysis): FullReport {
  const all = findingsFor(a.external)
  const findings = all.filter((f) => f.when !== 'unconfirmed')
  const unconfirmed = all.filter((f) => f.when === 'unconfirmed')
  const totals: Record<Risk, number> = { high: 0, medium: 0, low: 0, unknown: 0 }
  for (const f of findings) totals[f.risk]++

  const how: Partial<Record<Category, string>> = {}
  for (const c of sortedUnique(all.map((f) => f.category))) how[c] = FIX_BY_CATEGORY[c]

  const domains = new Set(findings.map((f) => f.domain)).size
  const summary =
    findings.length === 0
      ? 'No external domain found in the HTML that receives the visitor\'s IP. This does not prove there are none: see "scope".'
      : `${countPhrase(domains, 'external domain receives', 'external domains receive')} the visitor's IP ` +
        `(risk: ${totals.high} high, ${totals.medium} medium, ${totals.low} low, ${totals.unknown} unclassified)` +
        (unconfirmed.length > 0 ? `; ${unconfirmed.length} more could not be confirmed from the HTML alone.` : '.')

  const out: FullReport = {
    url: a.url,
    final_url: a.finalUrl,
    summary,
    risk_totals: totals,
    findings,
    unconfirmed,
    how_to_fix: how,
    conditions: legend(all.flatMap((f) => f.conditions ?? [])),
    risk_scale: RISK_SCALE,
    scope: SCOPE,
    disclaimer: DISCLAIMER,
  }
  if (a.truncated) out.truncated = true
  return out
}

// ---------------------------------------------------------------- descarga + análisis

export type PageFetcher = (url: string, opts?: FetchOptions) => Promise<FetchedPage>

/** Descarga la página (con todas las protecciones de `fetchPage`) y la analiza. */
export async function scanUrl(url: string, fetcher: PageFetcher = fetchPage): Promise<PageAnalysis> {
  const page = await fetcher(url)
  return analyzeHtml(page.html, url, page.finalUrl)
}
