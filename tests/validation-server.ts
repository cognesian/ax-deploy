// Servidor de validación de prueba: hace de «dirección del constructor» (docs/contrato-cobro.md §5).
//
// El contrato exige `https` y un servidor local no lo tiene. Se resuelve AQUÍ, sin excepción en el producto: el
// adaptador recibe y valida una URL https de verdad, y `server.fetch` (el hueco para tests que ya tenía Polar) desvía
// esa dirección, y solo esa, al servidor local. Petición, redirecciones, cortes y esperas son reales, del `fetch` de Node.
import { createServer, type IncomingHttpHeaders, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

export const VALIDATE_ORIGIN = 'https://pagos.example.com'
export const VALIDATE_URL = `${VALIDATE_ORIGIN}/api/license/validate`

export interface SeenRequest {
  method: string
  path: string
  headers: IncomingHttpHeaders
  body: string
}
export type Reply = (res: ServerResponse) => void

/** Responde un JSON (200 salvo que se diga otra cosa). */
export const answer =
  (body: unknown, status = 200): Reply =>
  (res) => {
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  }

export async function startValidationServer() {
  const seen: SeenRequest[] = []
  let reply: Reply = answer({ contract: 1, valid: false })
  const http = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += String(c)))
    req.on('end', () => {
      seen.push({ method: req.method ?? '', path: req.url ?? '', headers: req.headers, body })
      reply(res)
    })
  })
  await new Promise<void>((ok) => http.listen(0, '127.0.0.1', ok))
  const local = `http://127.0.0.1:${(http.address() as AddressInfo).port}`
  return {
    /** Todo lo que ha llegado. */
    seen,
    local,
    replyWith(r: Reply) {
      reply = r
    },
    fetch: ((url: string | URL | Request, init?: RequestInit) => {
      if (!String(url).startsWith(`${VALIDATE_ORIGIN}/`)) throw new Error(`Dirección inesperada en el test: ${String(url)}`)
      return fetch(String(url).replace(VALIDATE_ORIGIN, local), init)
    }) as typeof fetch,
    close() {
      http.closeAllConnections()
      return new Promise((ok) => http.close(ok))
    },
  }
}
