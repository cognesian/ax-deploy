// La vigilancia de Polar (scripts/polar-watch.ts): salta cuando cambia algo de lo que usamos y calla con lo demás. No usa
// la red: las especificaciones y las respuestas son simuladas.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  CURRENT_SPEC, READ, SANDBOX, SENT, VALIDATE_PATH, extract, nextVersion, report, specUrl, watch, type Snapshot,
} from '../scripts/polar-watch.js'
import { POLAR_API, POLAR_VALIDATE_PATH, PolarAdapter, ValidatedLicenseKeySchema } from '../src/billing/polar.js'

const snapshot = JSON.parse(readFileSync(new URL('../scripts/polar-watch.snapshot.json', import.meta.url), 'utf8')) as Snapshot

/** Especificación mínima con la forma de la de Polar: esquemas aparte, señalados con `$ref`. */
function spec(version: string) {
  const uuid = { type: 'string', format: 'uuid4', title: 'Id', description: 'The ID.' }
  return {
    info: { version },
    security: [] as unknown[],
    paths: {
      [VALIDATE_PATH]: {
        post: {
          description: 'Validate a license key.',
          requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Validate' } } } },
          responses: {
            '200': { content: { 'application/json': { schema: { $ref: '#/components/schemas/Validated' } } } },
            '400': {},
            '404': { content: { 'application/json': { schema: { $ref: '#/components/schemas/ResourceNotFound' } } } },
            '422': {},
          } as Record<string, unknown>,
        } as Record<string, unknown>,
      },
    } as Record<string, { post: Record<string, unknown> }>,
    components: {
      schemas: {
        Validate: {
          required: ['key', 'organization_id'],
          properties: {
            key: { type: 'string', title: 'Key' },
            organization_id: uuid,
            benefit_id: { anyOf: [uuid, { type: 'null' }] },
          } as Record<string, unknown>,
        },
        Validated: {
          required: ['id', 'status', 'organization_id', 'benefit_id', 'expires_at'],
          properties: {
            id: uuid,
            status: { type: 'string', const: 'granted' },
            organization_id: uuid,
            benefit_id: uuid,
            expires_at: { anyOf: [{ type: 'string', format: 'date-time', examples: ['2026-01-01T00:00:00Z'] }, { type: 'null' }] },
          } as Record<string, unknown>,
        },
        ResourceNotFound: { properties: { error: { type: 'string', const: 'ResourceNotFound' } } as Record<string, unknown> },
      },
    },
  }
}
type Spec = ReturnType<typeof spec>

const NOT_VALID = () => Response.json({ error: 'ResourceNotFound', detail: 'Not found' }, { status: 404 })

interface World {
  current?: Spec
  next?: Spec | (() => Response)
  /** Respuesta a la licencia inventada, según la versión pedida. */
  license?: (version: string | null) => Response
}
function run({ current = spec('2026-10'), next = spec('2027-01'), license = NOT_VALID }: World, saved = snapshot) {
  const asked: string[] = []
  const f = (async (url: string, init?: RequestInit) => {
    asked.push(url)
    if (url === CURRENT_SPEC) return Response.json(current)
    if (url === `${SANDBOX}${VALIDATE_PATH}`) return license(new Headers(init?.headers).get('polar-version'))
    if (typeof next === 'function') return next()
    return url === specUrl(next.info.version) ? Response.json(next) : new Response('<html>', { status: 404 })
  }) as typeof fetch
  return watch(saved, { fetch: f, sleep: async () => {} }).then((r) => ({ ...r, asked }))
}
/** Una especificación con un cambio. */
const changed = (version: string, change: (s: Spec) => void) => {
  const s = spec(version)
  change(s)
  return s
}
const schemas = (s: Spec) => s.components.schemas
const post = (s: Spec) => s.paths[VALIDATE_PATH]!.post

describe('vigila lo mismo que usa el adaptador', () => {
  it('dirección, datos que se envían y datos que se leen', async () => {
    expect(VALIDATE_PATH).toBe(POLAR_VALIDATE_PATH)
    expect(SANDBOX).toBe(POLAR_API.sandbox)
    expect(READ).toEqual(Object.keys(ValidatedLicenseKeySchema.shape))
    let sent: string[] = []
    const f = (async (_url: unknown, init?: RequestInit) => {
      sent = Object.keys(JSON.parse(String(init?.body)) as object)
      return NOT_VALID()
    }) as typeof fetch
    const id = '3f2b8c1e-7a4d-4e9b-9c2a-1d5e6f7a8b9c'
    const price = { amount: 9, currency: 'USD', type: 'one_time' } as const
    await new PolarAdapter({ provider: 'polar', organizationId: id, benefitId: id, checkoutUrl: 'https://example.com', price }, { fetch: f })
      .verifyAuthorization({ licenseKey: 'K' })
    expect(sent.sort()).toEqual([...SENT].sort())
  })
})

describe('calla cuando no cambia nada que usemos', () => {
  it('lo mismo que en la copia guardada', async () => {
    const r = await run({})
    expect(r.changes).toEqual([])
    expect(r.unreachable).toEqual([])
    expect(r.ok).toHaveLength(4)
  })

  it.each<[string, (s: Spec) => void]>([
    ['textos', (s) => { schemas(s).Validated.properties.status = { type: 'string', const: 'granted', title: 'Otro', description: 'Otro' } }],
    ['campos que no leemos', (s) => { schemas(s).Validated.properties.order_id = { type: 'string' }; schemas(s).Validated.required.push('order_id') }],
    ['datos opcionales que no enviamos', (s) => { schemas(s).Validate.properties.external_benefit_id = { type: 'string' } }],
    ['deja de admitir null en lo que enviamos', (s) => { schemas(s).Validate.properties.benefit_id = { type: 'string', format: 'uuid4' } }],
    ['otra dirección de la API', (s) => { s.paths['/v1/otra'] = { post: {} } }],
  ])('%s', async (_name, change) => {
    expect((await run({ next: changed('2027-01', change) })).changes).toEqual([])
  })

  it('al cambiar de trimestre compara la versión nueva con la última guardada', async () => {
    const r = await run({ current: spec('2027-01'), next: spec('2027-04') })
    expect(r.changes).toEqual([])
    expect(r.ok).toContain('Versión siguiente (2027-04): igual que la copia de la 2027-01')
  })
})

describe('salta cuando cambia algo que usamos', () => {
  it.each<[string, (s: Spec) => void, RegExp]>([
    ['desaparece la dirección', (s) => { delete s.paths[VALIDATE_PATH] }, /endpoint: .*NO EXISTE/],
    ['pide una clave', (s) => { post(s).security = [{ oat: [] }] }, /security: antes \[\], ahora \[\{"oat"/],
    ['pide otro dato obligatorio', (s) => { schemas(s).Validate.required.push('device') }, /request\.required.*device/],
    ['pide una cabecera obligatoria', (s) => { post(s).parameters = [{ in: 'header', name: 'X-Device', required: true }] }, /header: X-Device/],
    ['desaparece un dato que enviamos', (s) => { delete schemas(s).Validate.properties.benefit_id }, /request\.fields\.benefit_id.*NO EXISTE/],
    ['desaparece un dato que leemos', (s) => { delete schemas(s).Validated.properties.expires_at }, /response\.fields\.expires_at/],
    ['cambia el estado', (s) => { schemas(s).Validated.properties.status = { type: 'string', const: 'active' } }, /response\.fields\.status\.const: antes "granted", ahora "active"/],
    ['un dato que leemos deja de venir siempre', (s) => { schemas(s).Validated.required = ['id', 'status'] }, /alwaysPresent/],
    ['cambia el 404 de licencia', (s) => { schemas(s).ResourceNotFound.properties.error = { type: 'string', const: 'LicenseNotFound' } }, /licenseNotFound\.error.*LicenseNotFound/],
    ['aparece otro código de error', (s) => { (post(s).responses as Record<string, unknown>)['410'] = {} }, /statusCodes.*410/],
    ['avisa de que lo va a retirar', (s) => { post(s).deprecated = true }, /deprecated: antes false, ahora true/],
  ])('%s', async (_name, change, expected) => {
    // Primero en la siguiente: hay tiempo para arreglarlo.
    const next = await run({ next: changed('2027-01', change) })
    expect(next.changes.join('\n')).toMatch(expected)
    expect(next.changes.every((c) => c.startsWith('Versión siguiente (2027-01)'))).toBe(true)
    // Y también si cambiara en la vigente.
    expect((await run({ current: changed('2026-10', change) })).changes.join('\n')).toMatch(expected)
  })

  it.each<[string, () => Response]>([
    ['el 404 ya no dice que es de la licencia', () => Response.json({ detail: 'Not Found' }, { status: 404 })],
    ['pide autenticarse', () => Response.json({ error: 'Unauthorized' }, { status: 401 })],
    ['no entiende la pregunta', () => Response.json({ error: 'RequestValidationError' }, { status: 422 })],
    ['contesta que una licencia inventada vale', () => Response.json({ status: 'granted' })],
    ['contesta con una página web', () => new Response('<html>')],
  ])('licencia inventada: %s', async (_name, answer) => {
    const r = await run({ license: (version) => (version === null ? answer() : NOT_VALID()) })
    expect(r.changes).toHaveLength(1)
    expect(r.changes[0]).toContain('sin pedir versión, como los paquetes instalados')
    const n = await run({ license: (version) => (version === '2027-01' ? answer() : NOT_VALID()) })
    expect(n.changes).toHaveLength(1)
    expect(n.changes[0]).toContain('versión siguiente (2027-01)')
  })
})

describe('no poder mirar no es lo mismo que un cambio', () => {
  it('reintenta un fallo pasajero', async () => {
    let n = 0
    const r = await run({ license: () => (++n === 1 ? new Response('', { status: 503 }) : NOT_VALID()) })
    expect(r).toMatchObject({ changes: [], unreachable: [] })
  })

  it('si Polar no contesta o falta la versión siguiente, lo dice y sigue con lo demás', async () => {
    const down = await run({ license: () => new Response('', { status: 503 }) })
    expect(down.changes).toEqual([])
    expect(down.unreachable).toHaveLength(2)
    const missing = await run({ next: () => new Response('<html>', { status: 404 }) })
    expect(missing.changes).toEqual([])
    expect(missing.unreachable).toEqual([expect.stringContaining(specUrl('2027-01'))])
    expect(report(missing)).toContain('## No se ha podido mirar')
    expect(report(missing)).not.toContain('## Polar ha cambiado')
  })
})

describe('piezas', () => {
  it('calcula la versión siguiente', () => {
    expect(['2026-10', '2027-01', '2027-04', '2027-07'].map(nextVersion)).toEqual(['2027-01', '2027-04', '2027-07', '2027-10'])
    expect(() => nextVersion('v3')).toThrow(/forma de nombrar/)
  })

  it('aguanta un esquema que se contiene a sí mismo', () => {
    const s = changed('2027-01', (x) => { schemas(x).Validated.properties.status = { $ref: '#/components/schemas/Validated' } })
    expect(() => extract(s as never)).not.toThrow()
  })
})
