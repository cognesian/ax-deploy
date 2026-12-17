// Solo para tests: se carga con `node --import` en el server.js generado, que exige `https`. Desvía la dirección del
// constructor, y solo esa, al servidor de validación local. El producto no tiene ninguna excepción para esto.
const real = globalThis.fetch
globalThis.fetch = (url, init) => {
  if (!String(url).startsWith('https://pagos.example.com/')) throw new Error(`Dirección inesperada en el test: ${url}`)
  return real(String(url).replace('https://pagos.example.com', process.env.AX_TEST_VALIDATION_SERVER), init)
}
