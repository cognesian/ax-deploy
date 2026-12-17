// Pieza común de todos los adaptadores que comprueban una licencia por internet: qué licencias ni se preguntan, la
// memoria de respuestas (caché) y el margen de gracia. Cada adaptador solo pone su pregunta (`LicenseCheck`).
// Reglas en docs/contrato-cobro.md §7. Todo vive en la memoria del proceso: nada se escribe en el disco.
import type { Authorization } from './interface.js'

/** Espera máxima de una comprobación, incluida la lectura de la respuesta. */
export const LICENSE_TIMEOUT_MS = 10_000

/** Tiempo que se recuerda un resultado definitivo, para no preguntar en cada llamada. */
const CACHE_GRANTED_MS = 60 * 60 * 1000
const CACHE_INVALID_MS = 10 * 60 * 1000
/** Margen de gracia: si el servicio deja de contestar, la última confirmación sirve este tiempo. */
const GRACE_MS = 24 * 60 * 60 * 1000
/** En gracia, tiempo sin volver a preguntar tras un fallo: así una caída no hace esperar en cada llamada. */
const RETRY_PAUSE_MS = 60 * 1000
const MAX_KEY_LENGTH = 512

/** Lo que ha contestado el servicio. `expiresAt`: caducidad de la licencia, en milisegundos. */
export type LicenseCheck = { outcome: 'valid'; expiresAt?: number } | { outcome: 'invalid' } | { outcome: 'unavailable' }

export interface LicenseVerifierOptions {
  /** Pregunta al servicio por una licencia ya limpia. */
  check: (key: string) => Promise<LicenseCheck>
  now: () => number
  /** true: un «vale» no se recuerda más allá de la caducidad de la licencia. */
  capCacheAtExpiry: boolean
}

const GRANTED: Authorization = { authorized: true, tier: 'paid' }
const denied = (reason: NonNullable<Authorization['reason']>): Authorization => ({ authorized: false, tier: 'free', reason })

export class LicenseVerifier {
  readonly #opts: LicenseVerifierOptions
  readonly #cache = new Map<string, { until: number; result: Promise<Authorization> }>()
  /** Última confirmación real de cada licencia: de aquí sale el margen de gracia. */
  readonly #confirmed = new Map<string, { at: number; expiresAt: number; failedAt?: number }>()

  constructor(opts: LicenseVerifierOptions) {
    this.#opts = opts
  }

  async verify(licenseKey: string | undefined): Promise<Authorization> {
    const key = licenseKey?.trim()
    if (!key) return denied('missing')
    // Una licencia con caracteres de control o enorme no puede ser buena: no hace falta preguntar.
    if (key.length > MAX_KEY_LENGTH || /[\u0000-\u001f\u007f]/.test(key)) return denied('invalid')

    const now = this.#opts.now()
    const hit = this.#cache.get(key)
    if (hit && hit.until > now) return hit.result
    if (this.#paused(key, now) && this.#inGrace(key)) return GRANTED

    // Se guarda la promesa en curso para que dos llamadas simultáneas hagan una sola petición.
    const asked = this.#ask(key, now)
    const result = asked.then((a) => a.auth)
    this.#cache.set(key, { until: Number.POSITIVE_INFINITY, result })
    const { auth, rememberUntil } = await asked
    if (rememberUntil === undefined) this.#cache.delete(key)
    else this.#cache.set(key, { until: rememberUntil, result })
    return auth
  }

  /** Pregunta y decide. `rememberUntil: undefined` = no recordarlo (la próxima llamada vuelve a preguntar). */
  async #ask(key: string, askedAt: number): Promise<{ auth: Authorization; rememberUntil: number | undefined }> {
    const r = await this.#opts.check(key)
    if (r.outcome === 'valid') {
      const expiresAt = r.expiresAt ?? Number.POSITIVE_INFINITY
      this.#confirmed.set(key, { at: askedAt, expiresAt })
      const until = askedAt + CACHE_GRANTED_MS
      return { auth: GRANTED, rememberUntil: this.#opts.capCacheAtExpiry ? Math.min(until, expiresAt) : until }
    }
    if (r.outcome === 'invalid') {
      // Un «no vale» acaba con la gracia al instante, aunque después el servicio deje de contestar.
      this.#confirmed.delete(key)
      return { auth: denied('invalid'), rememberUntil: askedAt + CACHE_INVALID_MS }
    }
    // El fallo se apunta cuando se conoce: la espera de la propia pregunta no cuenta en la pausa.
    const last = this.#confirmed.get(key)
    if (last) last.failedAt = this.#opts.now()
    return { auth: this.#inGrace(key) ? GRANTED : denied('unavailable'), rememberUntil: undefined }
  }

  /**
   * ¿Acaba de fallar el servicio? Solo cuenta junto a `#inGrace`: fuera de la gracia se pregunta siempre. Si el reloj del
   * ordenador se atrasa, la pausa no se alarga.
   */
  #paused(key: string, now: number): boolean {
    const failedAt = this.#confirmed.get(key)?.failedAt
    return failedAt !== undefined && now >= failedAt && now < failedAt + RETRY_PAUSE_MS
  }

  /** ¿La confirmó el servicio hace menos de 24 horas y no ha caducado? Usar la gracia no la alarga. */
  #inGrace(key: string): boolean {
    const last = this.#confirmed.get(key)
    return last !== undefined && this.#opts.now() < Math.min(last.at + GRACE_MS, last.expiresAt)
  }
}
