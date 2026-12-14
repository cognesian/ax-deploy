# Pendiente antes del lanzamiento oficial

La primera publicación (v0.1, diciembre de 2026) es una **demo** con piezas provisionales. Antes de anunciar el
lanzamiento oficial o de cobrar de verdad, hay que completar esta lista. Agentes: si Armando pide «lanzamiento
oficial», «pasar a real», «cobrar de verdad» o la v0.2, recuérdale esta lista antes de nada.

- [ ] **Polar real:** cuenta live con datos fiscales y bancarios; crear en live el producto, el beneficio License Keys
      y el Checkout Link; precio real (en sandbox, 9 USD de prueba).
- [ ] **`ax.config.json` de https://github.com/cognesian/rgpd-asset-check:**
      `organizationId`, `checkoutUrl` y `benefitId` de live; quitar
      `sandbox: true`; `billing.price` igual al precio real de Polar; publicar una versión nueva.
- [ ] **Quitar la etiqueta «demo, pagos de prueba»** del README y de las descripciones.
- [ ] **Token de GitHub de un solo uso:** revocarlo si no ha caducado; publicar desde GitHub Actions (OIDC), sin tokens.
- [ ] **Nombre por dominio** (opcional): verificar `cognesian.com` por DNS y publicar como `com.cognesian/...`.
- [ ] **Límite conocido:** la licencia se comprueba en el ordenador del comprador y se puede saltar editando el
      `server.js`. No anunciar «antipiratería». Protección real: modo remoto/serverless (v2).
- [ ] **Escaparate:** README y logo de la organización `cognesian` en GitHub.
- [ ] **Decisión técnica abierta:** subir TypeScript (hoy 5.9 por la SPEC).
- [ ] **v2:** x402 solo tras revisar MiCA y fiscalidad; Python; serverless; más registros (columna derecha del §2).
