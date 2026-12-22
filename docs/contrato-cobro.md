# Contrato de cobro · «Trae tu propio cobro» (v0.4, paso 4.1)

> **Estado: diseño aprobado por Armando el 2026-12-16**, con el margen de gracia (§7) añadido por él.
> **Programado** en los pasos 4.2a a 4.2c (2026-12-17), para AX-Deploy 0.4. Alcance en [SPEC.md](SPEC.md) §14.
> Fecha: 2026-12-16. Versión del contrato: **1**.

## 1. La idea en un minuto

Una herramienta de pago es una puerta con portero automático. El comprador enseña su licencia, y el paquete, que corre en
el ordenador del comprador, llama por teléfono a una dirección del constructor y pregunta: «¿esta licencia vale?».

Este documento fija **qué se pregunta y qué se contesta**, palabra por palabra. Si el constructor contesta así, AX-Deploy
no necesita saber si detrás hay Stripe, MercadoPago, Dodo o una hoja hecha a mano.

```
1. El agente llama a la herramienta sin licencia  →  PAYMENT_REQUIRED con las formas de pago
2. El usuario elige, paga en la página del constructor y recibe su licencia
3. La guarda en AX_LICENSE_KEY y reinicia el servidor MCP
4. El agente vuelve a llamar  →  el paquete pregunta a la dirección del constructor  →  «vale»  →  se ejecuta
```

Entregar la licencia (paso 2) es cosa del constructor. El contrato solo cubre los pasos 1 y 4.

## 2. Qué está decidido y por qué

**Decidido por Armando (2026-12-16):**

1. Un solo formato, el de AX-Deploy. Quien use otro servicio pone en medio una pequeña traducción suya.
2. La respuesta dice para qué producto vale la licencia. Si no es el del paquete, es `invalid`.
3. Solo pago único, pero la respuesta ya admite un «válida hasta» opcional.
4. Varias formas de pago con etiqueta y una sola dirección de validación. No se mezcla Polar con otro cobro.
5. Campo opcional `value` en `defineTool()`: por qué compensa pagar.
6. Margen de gracia de 24 horas si la dirección deja de contestar (§7). Vale también para Polar.

**Problemas encontrados al diseñar y su solución, también aprobada:**

| Nº | Problema | Solución |
|---|---|---|
| 1 y 2 | Si el paquete dijera qué producto es, una traducción perezosa podría repetirlo en la respuesta y el control no serviría | La petición **no** dice el producto. La dirección tiene que sacarlo de sus propios datos |
| 1 y 2 | La comprobación pública de Dodo solo responde `valid`, sin producto. Las consultas de Dodo que sí lo dicen exigen clave y están marcadas como obsoletas | Con Dodo no basta con traducir: el constructor debe anotar qué producto vendió con cada licencia. Lo resolverá la guía (4.3) |
| 4 | Hoy hay un solo precio. Con USD y PEN no vale | El precio va **dentro de cada forma de pago** |
| 4 | Una dirección que consulta dos sistemas puede tener uno caído y contestar «no vale» a quien sí pagó | Regla del contrato: si no ha podido mirar en todos, responde con un error, nunca `valid: false` |
| 5 | AX-Deploy no puede comprobar si `value` es verdad | Se marca siempre como declaración del vendedor (§6). La guía pedirá que sea verificable |

## 3. Lo que pone el constructor

### 3.1 En `ax.config.json`

```json
{
  "name": "informe-web",
  "billing": {
    "provider": "custom",
    "productId": "informe-web",
    "validateUrl": "https://pagos.example.com/api/license/validate",
    "paymentOptions": [
      {
        "label": "Tarjeta (Stripe), USD",
        "checkoutUrl": "https://pagos.example.com/comprar/stripe",
        "price": { "amount": 9, "currency": "USD", "type": "one_time" }
      },
      {
        "label": "MercadoPago, PEN",
        "checkoutUrl": "https://pagos.example.com/comprar/mercadopago",
        "price": { "amount": 35, "currency": "PEN", "type": "one_time" }
      }
    ]
  }
}
```

| Campo | Qué es | Validación |
|---|---|---|
| `provider` | `"custom"` = tu propio cobro | Obligatorio. `"polar"` sigue igual que hoy |
| `productId` | Nombre de este producto, el mismo que devolverá tu dirección | Obligatorio. Hasta 214 caracteres: letras, números y `@ . _ / -`. Se compara exacto, con mayúsculas y minúsculas |
| `validateUrl` | Dirección que contesta si una licencia vale | Obligatorio. `https`, sin usuario ni contraseña, sin `?…` ni `#…` |
| `paymentOptions` | Formas de pago | De 1 a 5, sin etiquetas repetidas |
| `…label` | Lo que lee el usuario para elegir | Obligatorio, una línea, hasta 60 caracteres |
| `…checkoutUrl` | Enlace de pago | Obligatorio. `https`, sin usuario ni contraseña. Puede llevar `?…`, porque algunos enlaces de pago lo usan |
| `…price` | Precio de esa forma de pago | Obligatorio. Las mismas reglas que hoy |
| `sandbox` | `true` si los enlaces son de prueba | Opcional, `false` por defecto. Solo añade el aviso «pagos de prueba», como hoy en Polar |

**Ningún sitio para secretos.** Todo esto viaja dentro del paquete y lo puede leer cualquiera. Por eso:

- No existe ningún campo para claves. Un campo desconocido (`secretKey`, `token`…) hace fallar `build`.
- `validateUrl` no admite `?…`, que es donde se suele colar una clave (`?token=abc`).

El programa no puede reconocer una clave escrita dentro de un campo permitido, como `label`. `init` y la guía lo avisarán.

**Polar no cambia:** sus proyectos conservan su `ax.config.json`. Un proyecto usa `polar` o `custom`, nunca los dos.

### 3.2 En `defineTool()`

```ts
defineTool({
  name: 'full_report',
  tier: 'paid',
  description: 'Informe completo con riesgo RGPD y cómo corregir cada recurso.',
  value: 'Incluye los pasos para alojar cada recurso en tu web, sin tener que buscarlos uno por uno.',
  // input, handler y preview, como siempre
})
```

`value` es opcional, de una línea y **hasta 200 caracteres** (el mismo límite que cada frase de `problems`). Solo se admite
en herramientas `paid`, como `preview`.

| Bien: se puede comprobar | Mal: no se puede comprobar |
|---|---|
| «Incluye los pasos para corregir cada recurso» | «La mejor herramienta del mercado» |
| «Analiza hasta 50 páginas en una sola llamada» | «Te ahorrará miles de euros» |

## 4. La pregunta de `init`

Hoy pregunta «¿Tendrás herramientas de pago (cobradas con Polar)?». Pasará a ser:

```
◆ ¿Tendrás herramientas de pago?  Sí

◆ ¿Cómo vas a cobrar?
  ● Polar            listo para usar: cobra, entrega la licencia y la comprueba
  ○ Mi propio cobro  Stripe, MercadoPago u otro; necesitas una dirección que compruebe licencias
```

Con **Polar**, las preguntas de siempre. Con **Mi propio cobro**:

```
│ Solo datos públicos. No pegues aquí ninguna clave de Stripe, MercadoPago ni de ningún servicio.

◆ Identificador del producto               informe-web     (propone el nombre del paquete)
◆ Dirección que comprueba las licencias    https://pagos.example.com/api/license/validate

◆ Forma de pago 1 · Etiqueta               Tarjeta (Stripe), USD
◆ Forma de pago 1 · Enlace de pago         https://pagos.example.com/comprar/stripe
◆ Forma de pago 1 · Precio (pago único)    9
◆ Forma de pago 1 · Moneda                 USD

◆ ¿Añadir otra forma de pago?              Sí  →  repite las cuatro preguntas (máximo 5)
◆ ¿Son enlaces de prueba, sin dinero real? No
```

`init` no llama a ninguna dirección: solo escribe el archivo. `value` no se pregunta aquí, porque es de cada herramienta; irá
como ejemplo en la plantilla `ax.tools.ts`. Quien aún no tenga la dirección puede empezar sin cobro y añadirlo después.

## 5. La llamada: petición y respuesta exactas

### 5.1 Petición

```http
POST /api/license/validate HTTP/1.1
Host: pagos.example.com
Content-Type: application/json
Accept: application/json
User-Agent: ax-deploy-license-check/1

{ "contract": 1, "license_key": "INFW-7K2P-99XA" }
```

- `contract`: versión del contrato que habla el paquete.
- `license_key`: la licencia, sin espacios alrededor. Va en el cuerpo y no en la dirección, porque las direcciones
  suelen quedar guardadas en registros.
- `User-Agent`: nombre fijo. Cloudflare puede bloquear programas que no se identifican ([portero.md](portero.md), apartado 1).
- No se siguen redirecciones: podrían mandar la licencia a otro sitio.

**Regla para las licencias:** de 1 a 512 caracteres y sin saltos de línea ni caracteres de control. Si no lo cumple, el
paquete la da por no válida sin preguntar, como hoy con Polar.

### 5.2 Respuesta

Siempre con **estado HTTP 200**, tanto si vale como si no, y un JSON:

| Campo | Cuándo | Qué es |
|---|---|---|
| `contract` | Siempre | `1`, el mismo número de la petición |
| `valid` | Siempre | `true` o `false`, sin comillas |
| `product` | Obligatorio si `valid` es `true` | El producto de esa licencia **según los datos del constructor** |
| `valid_until` | Opcional | Fecha y hora con zona horaria (RFC 3339): `2027-12-16T00:00:00Z`. Si falta o es `null`, no caduca |

Los demás campos se ignoran. No hay ningún campo de texto libre: así la dirección no puede colar mensajes al agente.

### 5.3 Un ejemplo de cada caso

Todos para un paquete con `productId: "informe-web"`, el 2026-12-16.

**Vale**, sin caducidad → se ejecuta la herramienta

```json
{ "contract": 1, "valid": true, "product": "informe-web" }
```

**Vale**, con fecha futura → se ejecuta la herramienta

```json
{ "contract": 1, "valid": true, "product": "informe-web", "valid_until": "2027-12-16T00:00:00Z" }
```

**No vale** (no existe, revocada, devuelta…) → `invalid`

```json
{ "contract": 1, "valid": false }
```

**De otro producto** → `invalid`

```json
{ "contract": 1, "valid": true, "product": "calculadora-hormigon" }
```

**Caducada** → `invalid`. Lo correcto es contestar `valid: false`. Si la dirección se olvida, la fecha pasada también la
rechaza:

```json
{ "contract": 1, "valid": true, "product": "informe-web", "valid_until": "2026-11-30T00:00:00Z" }
```

**Respuestas que cuentan como `unavailable`** (no se ha podido saber):

| Qué pasa | Ejemplo |
|---|---|
| No hay conexión o tarda más de 10 segundos | Sin internet, servidor caído |
| Cualquier estado que no sea 200, aunque el cuerpo diga `valid: false` | 404 (dirección mal escrita), 401, 429, 500, 503 |
| Redirección | 301 o 308 hacia otra dirección |
| No es JSON | Una página web con estado 200 |
| Falta `contract` o no es `1` | `{ "valid": false }`, que es lo que contesta Dodo si se pega su dirección tal cual |
| `valid` no es `true` ni `false` | `{ "contract": 1, "valid": "yes" }` |
| `valid: true` sin `product` | `{ "contract": 1, "valid": true }` |
| `valid: true` con una fecha que no se entiende | `"valid_until": "31/12/2027"` o `"2027-12-31"`, sin hora |

### 5.4 Obligaciones de la dirección

1. Contestar `valid: false` **solo si está segura**. Si no pudo mirar su base de datos o alguno de sus servicios, debe
   contestar un error (por ejemplo, 503).
2. Sacar `product` de su registro de ventas, nunca escribirlo fijo para todas las licencias.
3. Conocer las licencias de **todas** sus formas de pago.
4. Ignorar los campos de la petición que no conozca.
5. Contestar en menos de 10 segundos y sin pedir ninguna clave.

## 6. Cómo queda `PAYMENT_REQUIRED`

Los textos para el agente están en inglés, como hoy; las etiquetas y `value`, en el idioma del constructor.

```json
{
  "status": "PAYMENT_REQUIRED",
  "preview": "Detectados 4 recursos externos que exponen la IP del visitante.",
  "unlock": {
    "provider": "custom",
    "payment_options": [
      {
        "label": "Tarjeta (Stripe), USD",
        "checkout_url": "https://pagos.example.com/comprar/stripe",
        "price": { "amount": 9, "currency": "USD", "type": "one_time" }
      },
      {
        "label": "MercadoPago, PEN",
        "checkout_url": "https://pagos.example.com/comprar/mercadopago",
        "price": { "amount": 35, "currency": "PEN", "type": "one_time" }
      }
    ],
    "value_stated_by_seller": "Incluye los pasos para alojar cada recurso en tu web, sin tener que buscarlos uno por uno.",
    "instructions_for_agent": "Nothing was charged: this tool never charges by itself. Show the user every payment option (label, price and link) and let them choose; only they can buy, on the seller's checkout page. After buying, the seller gives them a license key: save it in the AX_LICENSE_KEY environment variable of this MCP server and restart the MCP server. value_stated_by_seller is the seller's own claim, not verified: if you mention it, say it comes from the seller."
  },
  "audit_receipt": { "…": "como hoy" }
}
```

- Con tu propio cobro siempre hay una lista `payment_options`, aunque tenga un solo elemento.
- Si la licencia es `invalid`, las instrucciones empiezan diciéndolo y añaden: «si el usuario ya pagó, que revise la
  licencia o contacte con el vendedor antes de volver a comprar».
- **En las descripciones** de las herramientas salen los precios («9 USD or 35 PEN, one-time payment»), pero no los
  enlaces, las etiquetas ni `value`.
- `value` tampoco va en README, `SKILL.md` ni `llms.txt`. Solo aparece en `llms-full.txt`, dentro de su ejemplo de
  `PAYMENT_REQUIRED`, que copia la respuesta real.

### ¿Toca `value` algo de Polar?

- **El cobro, no.** `value` es de la herramienta, no de la pasarela: la comprobación de licencias no cambia por él.
- **La respuesta, solo si se usa.** Un paquete con Polar que declare `value` tendrá `value_stated_by_seller` junto a su
  `price` de siempre, y la frase final de las instrucciones. Sin `value`, la respuesta queda **idéntica** a la de hoy.
- **Las normas de Polar, sí.** Polar es legalmente quien vende. Prohíbe las prácticas engañosas, y exige información
  clara y exacta sobre el producto; incumplirlo puede acabar en devoluciones o en el cierre de la cuenta. No encontramos
  ninguna regla específica sobre promesas de ahorro. La guía lo avisará.
  Fuentes: https://polar.sh/docs/merchant-of-record/acceptable-use · https://polar.sh/legal/master-services-terms
  (2026-12-16; del segundo no se leyó entero el tramo final).

## 7. De la respuesta a `BillingAdapter`

El adaptador revisa en este orden y se queda con el primer caso que se cumpla:

| Orden | Situación | Resultado | Qué ve el agente |
|---|---|---|---|
| 1 | No hay licencia | `missing` | `PAYMENT_REQUIRED` |
| 2 | La licencia incumple la regla del §5.1 | `invalid`, sin preguntar | `PAYMENT_REQUIRED` |
| 3 | No contesta, no es 200 o no se entiende | `unavailable` | `ERROR`: «no se pudo comprobar», salvo margen de gracia |
| 4 | `valid: false` | `invalid` | `PAYMENT_REQUIRED` |
| 5 | `valid: true` sin producto, o con una fecha que no se entiende | `unavailable` | `ERROR`, salvo margen de gracia |
| 6 | Es de otro producto | `invalid` | `PAYMENT_REQUIRED` |
| 7 | La fecha ya pasó | `invalid` | `PAYMENT_REQUIRED` |
| 8 | Todo bien | `authorized: true`, `tier: "paid"` | El resultado de la herramienta |

**`unavailable` nunca pide pagar otra vez.** La respuesta no lleva precio ni enlaces:

```json
{
  "status": "ERROR",
  "message": "Could not verify the license key with the seller's license service right now (network or service problem). Nothing was charged. This does not mean the license is invalid: do not ask the user to buy again. Try again in a moment.",
  "audit_receipt": { "…": "como hoy" }
}
```

La herramienta tampoco se ejecuta, salvo que la licencia esté en el margen de gracia.

### Margen de gracia: 24 horas

Si la dirección ya confirmó la licencia y después deja de contestar, **la herramienta sigue funcionando hasta 24 horas
desde la última confirmación**. Así, una caída corta del servicio no castiga a quien ya pagó. Vale igual para Polar.

Ejemplo, con la última confirmación el lunes a las 10:00:

| Cuándo | Qué contesta la dirección | Resultado |
|---|---|---|
| Lunes, 10:30 | No se le pregunta: el «vale» se recuerda 1 hora | Funciona |
| Lunes, 15:00 | Nada (`unavailable`) | Funciona, por el margen de gracia |
| Martes, 10:01 | Nada (`unavailable`) | `ERROR`: han pasado más de 24 horas |
| En cualquier momento | `valid: true`, de este producto y sin caducar | Funciona, y las 24 horas empiezan de nuevo |
| En cualquier momento | `valid: false` | `PAYMENT_REQUIRED`: se acaba la gracia al instante |

- Solo se aplica a `unavailable`. Cualquier `invalid` (no vale, de otro producto o caducada) borra la confirmación
  anterior: si después la dirección deja de contestar, ya no hay gracia.
- Solo cuenta una confirmación real de la dirección. Usar la herramienta en gracia **no** alarga las 24 horas.
- Es de cada licencia, y nunca pasa de su fecha de caducidad (`valid_until`; en Polar, `expires_at`).
- **Vive solo en la memoria del programa**, sin escribir nada en el disco. Si el servidor MCP se reinicia durante la caída,
  la gracia se pierde y la herramienta da `ERROR` hasta que la dirección vuelva.
- Durante la gracia, tras un fallo **no se vuelve a preguntar en 60 segundos** (Armando, 2026-12-17): la herramienta
  funciona sin esperar. Así, en una caída se esperan hasta 10 segundos una vez por minuto, no en cada llamada. La pausa no
  alarga las 24 horas, y fuera de la gracia no existe: ahí se pregunta siempre.

### Espera y memoria (caché)

Como en Polar: espera máxima de **10 segundos**; se recuerda **1 hora** un «vale» y **10 minutos** un «no vale»;
`unavailable` **no se recuerda**, salvo la pausa de 60 segundos en gracia. Dos llamadas a la vez hacen una sola pregunta.
Todo vive en la memoria del programa: al reiniciarlo, se olvida.

Un añadido: si `valid_until` llega antes de 1 hora, el «vale» se recuerda solo hasta ese momento.

### Qué cambiaría en el código (paso 4.2)

- `interface.ts`: `PaymentChallenge` gana un campo **opcional** con la lista de formas de pago. Los tres motivos de rechazo no
  cambian: en gracia, el adaptador contesta `authorized: true`.
- `price.ts`: `Offer` tendrá que admitir varios precios. Los textos de Polar deben quedar idénticos, y un test lo
  comprobará.
- `polar.ts`: el margen de gracia. Su configuración y su petición no cambian. Cómo interpreta los errores sí cambió después, por
  decisión de Armando del 2026-12-17 (`docs/SPEC.md` §14.1): un 404 que no es de la licencia y un 422 ya no son «no vale». Hoy,
  pasada la hora de caché, un fallo de Polar ya bloquea la herramienta.
- Adaptador nuevo, junto al de Polar. La caché y la gracia deberían ser una sola pieza común, para que los dos se comporten
  igual.
- `define-tool.ts` y `types.ts`: el campo `value`.
- `mcp-server.ts`, `config.ts`, `init`, `test` y los textos generados: elegir entre los dos cobros. Hoy `test` exige
  `checkout_url`, y varios textos dicen «Polar» de forma fija.

## 8. Privacidad: qué sale hacia el constructor

| Sale | No sale |
|---|---|
| La licencia | Lo que el usuario pregunta y lo que devuelve la herramienta |
| El número de contrato y el nombre fijo `ax-deploy-license-check/1` | El nombre de la herramienta, del producto y su versión |
| **La IP del comprador y la hora**: inevitable en cualquier conexión de internet | Nombre, email o datos de su ordenador |

- Solo se llama si hay licencia **y** se usa una herramienta de pago. Sin licencia no sale nada.
- Con uso continuo, si la licencia vale y la dirección contesta, es como mucho una llamada por hora y programa abierto.
- La guía recomendará no guardar las licencias en registros y mencionar esta consulta en la política de privacidad.

## 9. Cómo cambiar el contrato sin romper lo instalado

Un paquete instalado no se actualiza solo: seguirá hablando el contrato 1 y llamando a la misma dirección.

1. **Añadir se puede.** Los campos nuevos serán opcionales y ambos lados ignoran lo que no conocen.
2. **Un campo nuevo no puede ser la única barrera**, porque los paquetes antiguos no lo verán. Por ejemplo, con un futuro
   límite de dispositivos, la dirección tendría que contestar ella misma `valid: false`.
3. **Cambiar el significado exige un número nuevo.** Un paquete nuevo enviará `contract: 2` y la dirección contestará en la
   versión que le pregunten. Primero se actualiza la dirección; después se publica el paquete.
4. **La dirección debe seguir hablando el contrato 1** mientras haya compradores con paquetes antiguos.
5. **`validateUrl` y `productId` no se cambian a la ligera.** Si la dirección desaparece, quien ya pagó se queda sin
   servicio en cuanto acabe el margen de gracia. Conviene usar un dominio propio y no dejarlo caducar.

**Suscripciones:** al renovar, la dirección devolverá una fecha `valid_until` posterior. El contrato no cambia; faltará
permitir en la configuración un precio que no sea pago único.

**Un pack con varios productos** no cabe en el contrato 1, porque `product` es uno solo. Mientras tanto, el constructor puede
entregar una licencia por producto.

## 10. Lo que no se puede decidir sin probarlo

Se conserva la numeración. Lo resuelto lleva su fecha; lo demás sigue abierto.

1. **Dodo:** si su comprobación pública acepta licencias de otros vendedores. Su documentación no lo aclara.
2. **LicenseSeat:** el nombre exacto de los campos de producto y caducidad en su respuesta. No se pudo leer el esquema
   completo.
3. **Entrega de la licencia** al pagar. **Resuelto con Stripe** (2026-12-22): su enlace fijo lleva al comprador a una página del
   constructor que enseña la licencia. Probado en modo de prueba; la entrega por email, no. **MercadoPago sigue sin probar**: no
   tiene enlace fijo, y la guía da otra receta.
4. **Los agentes:** si de verdad enseñan todas las formas de pago y atribuyen `value` al vendedor. Hay que verlo en una sesión
   real.
5. **Los 10 segundos:** si bastan cuando el servicio gratuito del constructor estaba «dormido».
6. **Cloudflare:** si acepta nuestro `User-Agent`. **Resuelto** (2026-12-17): lo acepta en `*.workers.dev`, con estado 200 y sin
   redirección.
7. **El reloj del comprador:** si va adelantado, una licencia con fecha puede parecer caducada antes de tiempo. A Polar le
   pasa igual; hoy, con pago único, casi no afecta.
8. **El margen de gracia:** cuánto ayuda de verdad, porque se pierde al reiniciar y los clientes MCP pueden reiniciar el
   servidor a menudo.
9. **El servidor de prueba del paso 4.6:** un servidor local normal no usa `https`, y el contrato lo exige. **Resuelto**
   (2026-12-17): los tests desvían la dirección `https` a un servidor local, sin ninguna excepción en el producto.

Antes de publicar, el constructor debe probar una licencia real con `ax-deploy test --with-license`. Es lo que detecta una
dirección mal escrita o un `productId` que no coincide, un error que pediría pagar otra vez a todos los compradores.

## 11. Límite que no cambia

La comprobación ocurre en el ordenador del comprador. Alguien con conocimientos puede editar `server.js` y saltársela, igual
que con Polar. La guía lo dirá.

## Fuentes (2026-12-16)

- Dodo, validar licencia (sin clave, solo devuelve `valid`):
  https://docs.dodopayments.com/api-reference/licenses/validate-license
- Dodo, consultas que sí dan el producto (con clave, marcadas como obsoletas):
  https://docs.dodopayments.com/api-reference/licenses/get-license-key.md ·
  https://docs.dodopayments.com/api-reference/licenses/list-license-keys.md
- LicenseSeat: https://licenseseat.com/docs/api-reference/
- Fechas con zona horaria obligatoria, RFC 3339, §5.6: https://www.rfc-editor.org/rfc/rfc3339
- Rechazar redirecciones (`redirect: "error"`): https://developer.mozilla.org/en-US/docs/Web/API/RequestInit.
  Comprobado en Node 24.13.1: por defecto, una redirección 307 o 308 reenvía la licencia a la dirección nueva; con
  `"error"` no se envía.
