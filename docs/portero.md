# El portero · investigación para cobrar con Stripe y MercadoPago (v0.4, paso 1)

> **Decisión final (Armando, 2026-12-16): «Trae tu propio cobro».** AX-Deploy **no** va a programar porteros para Stripe
> ni MercadoPago. El cobro es del constructor, que da su enlace de pago y una dirección de validación. El alcance y el
> plan están en [SPEC.md](SPEC.md), §14 y §15.
>
> Este documento es la **base de la guía para constructores** (paso 4.3), no un plan de código nuestro. Se conserva como
> se escribió, así que tres partes ya no están vigentes: la «opción C» como plan de AX-Deploy, el «Orden propuesto para
> programar» del final y el apartado «Lo que ya no es exacto en la SPEC y en destinos.md», ya corregido en ambos.

Fecha de consulta de todas las fuentes: **2026-12-16**. Solo investigación: no se ha programado nada, no se ha creado
ninguna cuenta y no se ha probado ninguna API. Los precios y límites son los publicados ese día.

## Qué es el portero

Con Polar, el servidor MCP que corre en el ordenador del comprador pregunta directamente a Polar si la licencia vale, sin
llevar ninguna clave secreta. Stripe y MercadoPago no tienen licencias, y consultar un pago exige una clave secreta que
no se puede meter en un programa que se descarga cualquiera. Hace falta un programa pequeño en medio: **el portero**.

Hace cuatro cosas:

1. **Abre el cobro:** pide a Stripe o MercadoPago una página de pago y manda allí al comprador.
2. **Escucha el aviso de «pagado»** (un *webhook*: la pasarela llama a una dirección del portero).
3. **Crea la licencia** y la guarda en una base de datos.
4. **Responde «vale / no vale»** cuando el servidor MCP del comprador pregunta por una licencia.

**Decisión ya tomada (opción C):** el portero vive en la cuenta **del constructor**. Cognesian no aloja nada y no guarda
ninguna clave de nadie.

**Límite que no cambia:** como con Polar, la comprobación ocurre en el ordenador del comprador, y alguien con
conocimientos puede editar `server.js` y saltársela. El portero protege las claves del constructor, no impide eso.

---

## 1. ¿Dónde puede vivir el portero?

| | Cloudflare Workers | Supabase | Netlify | Vercel |
|---|---|---|---|---|
| **¿Gratis y vendiendo?** | Sí; no encontramos prohibición de uso comercial | Sí; no encontramos prohibición en lo leído (no se revisó el contrato) | La página de precios no lo prohíbe; el contrato no se pudo leer | **No.** El plan gratuito es solo para uso «personal or non-commercial» |
| **Límites gratis** | 100.000 peticiones/día; 10 ms de cálculo por petición | 500.000 llamadas/mes; base de datos de 500 MB; 2 proyectos activos | 300 créditos/mes (cada publicación gasta 15) | 1.000.000 de llamadas/mes; 4 h de cálculo |
| **¿Se puede parar solo?** | Al pasar el límite diario da error hasta el día siguiente | **Sí: se pausa tras ~1 semana con poca actividad** (avisa por email) | **Sí: al agotar los créditos se pausan todos los proyectos** hasta el ciclo siguiente | Al pasar el límite, normalmente hay que esperar 30 días |
| **Primer plan de pago** | 5 USD/mes | 25 USD/mes | 9 USD/mes | 20 USD/mes por desarrollador |
| **Dónde van las claves secretas** | Secretos cifrados, ocultos tras guardarlos; panel o `npx wrangler secret put` | «Edge Function Secrets»; panel o `supabase secrets set`; sin volver a publicar | Variable marcada «Contains secret values»: no se puede volver a leer | Variable tipo «Secret»: no se puede volver a leer; exige volver a publicar |
| **Cómo se publica** | `npx wrangler deploy`, panel o **botón «Deploy to Cloudflare»**, que crea la base de datos y pide las claves | `supabase functions deploy`, panel o GitHub Actions | `netlify deploy --prod`, Git o botón | `vercel --prod`, Git o botón |
| **Dónde se guardan las licencias** | D1 (SQL) incluida: 5 GB y 100.000 escrituras/día | Postgres incluido | Netlify Database (Postgres) o Blobs | Hay que añadir una de terceros (Neon, Supabase, Upstash…) |
| **Pega con los webhooks** | La dirección gratuita `*.workers.dev` es para proyectos no críticos; recomiendan dominio propio | Hay que desactivar `verify_jwt` en esa función o responde 401 | Un proyecto nuevo puede nacer **privado**: hay que hacerlo público | Ninguna en el dominio de producción; las direcciones de prueba están protegidas |
| **Fuente (URL, fecha)** | [límites](https://developers.cloudflare.com/workers/platform/limits/) · [precios](https://developers.cloudflare.com/workers/platform/pricing/) · [secretos](https://developers.cloudflare.com/workers/configuration/secrets/) · [botón](https://developers.cloudflare.com/workers/platform/deploy-buttons/) · [D1](https://developers.cloudflare.com/d1/platform/pricing/) · [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) · [términos](https://www.cloudflare.com/terms/) (2026-12-16) | [precios](https://supabase.com/pricing) · [límites](https://supabase.com/docs/guides/functions/limits) · [pausa](https://supabase.com/docs/guides/platform/free-project-pausing) · [secretos](https://supabase.com/docs/guides/functions/secrets) · [publicar](https://supabase.com/docs/guides/functions/deploy) · [webhook de Stripe](https://supabase.com/docs/guides/functions/examples/stripe-webhooks) (2026-12-16) | [precios](https://www.netlify.com/pricing/) · [créditos](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work) · [secretos](https://docs.netlify.com/build/environment-variables/secrets-controller) · [publicar](https://docs.netlify.com/deploy/create-deploys) · [privacidad](https://docs.netlify.com/manage/security/secure-access-to-sites/project-visibility) · [base de datos](https://docs.netlify.com/build/data-and-storage/netlify-database) (2026-12-16) | [términos, §4](https://vercel.com/legal/terms) · [plan Hobby](https://vercel.com/docs/plans/hobby) · [secretos](https://vercel.com/docs/environment-variables/sensitive-environment-variables) · [publicar](https://vercel.com/docs/cli/deploy) · [almacenamiento](https://vercel.com/docs/marketplace-storage) · [protección](https://vercel.com/docs/deployment-protection) (2026-12-16) |

Detalles que afectan a la decisión:

- **Vercel gratis queda descartado para vender.** Un portero que cobra es uso comercial: haría falta el plan Pro.
- **Supabase gratis tiene un riesgo concreto:** si el producto vende poco, la base de datos se duerme y **los compradores
  que ya pagaron dejan de poder usarlo**. Unas pocas consultas al día suelen evitarlo, según Supabase, pero no lo garantiza.
- **En Cloudflare, las licencias deben ir en D1, no en KV.** KV puede tardar 60 segundos o más en reflejar un cambio: el
  comprador pagaría y su licencia «no existiría» durante un rato.
  Fuente: https://developers.cloudflare.com/kv/concepts/how-kv-works/ (2026-12-16)
- **En `*.workers.dev`, Cloudflare bloquea algunos programas que no se identifican** (error 1010). El servidor MCP tendría
  que presentarse con un nombre propio (cabecera `User-Agent`).
- **Los 10 ms de cálculo** no cuentan el tiempo de espera a Stripe, MercadoPago o la base de datos. Debería bastar, pero
  es una suposición nuestra: hay que medirlo en la prueba.

---

## 2. Variante: una ruta dentro de su propia app Next.js

Para quien ya tiene una app (por ejemplo la comunidad SaaS Factory: Next.js + Supabase, en Vercel o en un VPS con Coolify),
el portero puede ser **unos archivos más dentro de esa app**, sin contratar nada nuevo.

| Pregunta | Respuesta | Fuente (URL, fecha) |
|---|---|---|
| ¿Se puede? | Sí, con «Route Handlers»: archivos `app/api/…/route.ts` que reciben y responden peticiones | https://nextjs.org/docs/app/api-reference/file-conventions/route (2026-12-16) |
| ¿Se puede comprobar la firma del aviso? | Sí: `await request.text()` da el mensaje tal como llegó, que es lo que exige la firma de Stripe | https://nextjs.org/docs/app/guides/backend-for-frontend (2026-12-16) |
| ¿Dónde van las claves? | En variables de entorno **sin** el prefijo `NEXT_PUBLIC_`. Con ese prefijo, la clave acabaría a la vista en el navegador | https://nextjs.org/docs/app/guides/environment-variables (2026-12-16) |
| ¿Y en Coolify? | En las variables de la app, con **«Lock»**: después nadie puede ver ni copiar el valor. No se puede desbloquear, solo sustituir | https://coolify.io/docs/applications/configuration/environment-variables (2026-12-16) |
| ¿Cuándo no funciona? | Si la app está exportada como web estática. En Coolify hay que usar «Server build (NodeJS)», no «Static build» | https://nextjs.org/docs/app/guides/static-exports · https://coolify.io/docs/applications/framework-examples/javascript/nextjs (2026-12-16) |
| ¿Dónde se guardan las licencias? | En una tabla nueva de su Supabase. Si es un proyecto gratuito, también se puede pausar (apartado 1) | https://supabase.com/docs/guides/platform/free-project-pausing (2026-12-16) |
| ¿Y si la app está en Vercel gratis? | Mismo problema: ese plan no permite uso comercial | https://vercel.com/legal/terms (2026-12-16) |

**A favor:** nada nuevo que contratar ni mantener. **En contra:** si la app se cae, las licencias tampoco se validan, y
AX-Deploy tendría que convivir con código ajeno. Lo prudente sería que generase los archivos y las instrucciones, sin
modificar la app por su cuenta.

---

## 3. Stripe

| Pregunta | Respuesta | Fuente (URL, fecha) |
|---|---|---|
| ¿Cómo se abre el cobro? | El portero pide a Stripe una «Checkout Session» con su clave secreta, en modo `payment` (pago único) o `subscription`. Stripe devuelve la dirección de su página de pago | https://docs.stripe.com/api/checkout/sessions/create (2026-12-16) |
| ¿Cómo ponemos nuestro identificador? | En `client_reference_id` (hasta 200 caracteres) y en `metadata` (hasta 50 datos). Para que llegue también al pago o a la suscripción hay que copiarlo en `payment_intent_data.metadata` o `subscription_data.metadata` | https://docs.stripe.com/metadata (2026-12-16) |
| ¿Qué aviso significa «pagado»? (pago único) | `checkout.session.completed`, **solo si `payment_status` no es `unpaid`**. Con métodos lentos (p. ej. domiciliación) el bueno es `checkout.session.async_payment_succeeded` | https://docs.stripe.com/checkout/fulfillment (2026-12-16) |
| ¿Y en suscripción? | `invoice.paid`, comprobando que la suscripción está `active`: da o alarga el acceso | https://docs.stripe.com/billing/subscriptions/webhooks (2026-12-16) |
| ¿Cuándo se retira la licencia? | Suscripción: `customer.subscription.deleted`, `customer.subscription.updated`, `invoice.payment_failed`. Devolución o disputa: `charge.refunded`, `charge.dispute.created` | https://docs.stripe.com/billing/subscriptions/webhooks (2026-12-16) |
| ¿Cómo sabemos que el aviso es de Stripe? | Trae una firma (`Stripe-Signature`) que se comprueba con un secreto propio del webhook (`whsec_…`) y la librería oficial. Sin firma válida se rechaza | https://docs.stripe.com/webhooks (2026-12-16) |
| ¿Puede llegar repetido? | Sí, repetido y desordenado; si fallamos, reintenta hasta 3 días. Hay que anotar los avisos ya tratados y permitir **una sola licencia por compra** | https://docs.stripe.com/webhooks (2026-12-16) |
| ¿Y si pedimos dos veces el mismo cobro? | La cabecera `Idempotency-Key` evita crearlo duplicado | https://docs.stripe.com/api/idempotent_requests (2026-12-16) |
| ¿Qué clave usar? | Una clave **restringida** (`rk_…`) con los permisos justos, no la general | https://docs.stripe.com/keys (2026-12-16) |
| ¿En qué países se puede vender? | España sí. De Latinoamérica, la lista oficial solo incluye **México y Brasil** | https://stripe.com/es/global (2026-12-16) |

---

## 4. MercadoPago

| Pregunta | Respuesta | Fuente (URL, fecha) |
|---|---|---|
| ¿Cómo se abre el cobro? | Hay **dos versiones** de Checkout Pro. La nueva, **Orders** (`POST /v1/orders`), es la que MercadoPago recomienda priorizar. La anterior es **Preferences** (`POST /checkout/preferences`). Ambas devuelven una dirección de pago | https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/create-order · https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-preferences/create-payment-preference (2026-12-16) |
| ¿Cómo ponemos nuestro identificador? | En `external_reference`: en Checkout Pro, hasta 64 caracteres (letras, números, `-` y `_`), sin datos personales | https://www.mercadopago.com.ar/developers/es/reference/online-payments/checkout-pro/create-order/post (2026-12-16) |
| ¿Qué aviso significa «pagado»? (pago único) | Orders: aviso `order` con estado `processed` y detalle `accredited`. Preferences: aviso `payment`. En los dos casos el portero **pregunta después a MercadoPago** por el estado real antes de dar la licencia | https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/notifications · https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-preferences/payment-notifications (2026-12-16) |
| ¿Y en suscripción? | Es otra API (`/preapproval`) y pide el email del comprador. Avisos: `subscription_preapproval`, `subscription_authorized_payment` y `payment`. No traen los datos: hay que consultarlos | https://www.mercadopago.com.ar/developers/es/docs/subscriptions/subscription-notifications (2026-12-16) |
| ¿Cómo sabemos que el aviso es suyo? | Trae una firma (`x-signature`) que se comprueba con la clave secreta de la aplicación. El SDK oficial para Node trae el comprobador | https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/notifications (2026-12-16) |
| ¿Puede llegar repetido? | Sí. Hay que responder en 22 segundos; si no, reintenta 8 veces a lo largo de varios días. Una sola licencia por compra, como en Stripe | https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/resources/notifications/webhooks (2026-12-16) |
| ¿Y si pedimos dos veces el mismo cobro? | En Orders la cabecera `X-Idempotency-Key` es **obligatoria** | https://www.mercadopago.com.ar/developers/es/reference/online-payments/checkout-pro/create-order/post (2026-12-16) |

### Diferencias por país

| País | Moneda | ¿Orders, Preferences y Suscripciones documentadas? | ¿Débito en suscripciones? | ¿Pide verificar identidad para suscripciones? |
|---|---|---|---|---|
| Argentina | ARS | Sí | Sí | Sí |
| Brasil | BRL | Sí | No | Sí |
| Chile | CLP | Sí | Sí | Sí |
| Colombia | COP | Sí | No | Sí |
| México | MXN | Sí | Sí | Sí |
| Perú | PEN | Sí | Sí | No consta |
| Uruguay | UYU | Sí | No | No consta |

Fuentes (2026-12-16): https://www.mercadopago.com.ar/developers/es/docs/subscriptions/how-tos/payment-methods-by-country ·
https://www.mercadopago.com.ar/developers/es/docs/subscriptions/overview · índice de documentación de cada país
(p. ej. https://www.mercadopago.cl/developers/es/docs/llms.txt).

- **España no aparece.** Se cobra en la moneda del país de la cuenta vendedora: un constructor español sin cuenta en
  uno de esos países no puede usarlo.
- El sistema de avisos y la firma se leyeron en la documentación de Argentina. En los demás países se comprobó que
  existen las mismas secciones, no que cada página diga exactamente lo mismo.
- **Contradicción en su documentación:** una página dice que los avisos de suscripciones no se pueden configurar desde
  el panel y otra que sí. Solo se aclara probándolo.

---

## 5. Servicios de licencias que validan sin clave secreta

La pregunta: ¿hay alguien que ya haga de portero? Solo se ha usado documentación oficial.

| Servicio | ¿Valida sin clave secreta? | ¿Con su Stripe? | ¿Con su MercadoPago? | Precio y comisión | Fuente (URL, fecha) |
|---|---|---|---|---|---|
| **Polar** (la actual) | **Sí** | No: Polar es la pasarela | No | Sin cuota: 5 % + 0,50 USD; +1,5 % tarjetas de fuera de EE. UU. | https://polar.sh/docs/api-reference/customer-portal/license-keys/validate · https://polar.sh/docs/merchant-of-record/fees (2026-12-16) |
| **LicenseManager.dev** | **Sí** | **Sí, sin portero**, pero hay que darle una clave restringida de Stripe | No directamente | Gratis hasta 100 licencias activas; luego 29 €/mes. Sin comisión | https://licensemanager.dev/docs/integrate/validating-keys · https://licensemanager.dev/docs/stripe/connecting · https://licensemanager.dev/docs/account/billing (2026-12-16) |
| **LicenseSeat** | **Sí**, con una clave pública | **Sí, sin portero**, solo con Payment Links y sin darle la clave de Stripe. Cancelar la suscripción no retira la licencia por sí solo | No | Gratis hasta 100 dispositivos; luego desde 9 USD/mes. Sin comisión | https://licenseseat.com/docs/software-licensing-api-selling-license-keys-with-stripe/ · https://licenseseat.com/pricing/ (2026-12-16) |
| **Keygen** | **Sí** | Con un servidor propio o Zapier: **no evita el portero** | No encontrada | 299 USD/mes el nivel visible (10.000 usuarios); hay edición gratuita para instalar uno mismo | https://keygen.sh/docs/validating-licenses/ · https://keygen.sh/integrate/stripe/ · https://keygen.sh/pricing/ (2026-12-16) |
| **Dodo Payments** | **Sí** | No: es la pasarela, como Polar | No | 4 % + 0,40 USD; +1,5 % internacional | https://docs.dodopayments.com/api-reference/licenses/validate-license · https://dodopayments.com/pricing (2026-12-16) |
| **Freemius** | **Sí** (al activar) | No: es la pasarela | No | 3,8 % + 0,50 USD | https://freemius.com/help/api/licenses/activate/ · https://freemius.com/pricing/ (2026-12-16) |
| **Gumroad** | Probable: el ejemplo oficial no lleva clave, pero no lo dice expresamente | No: es la pasarela | No | 10 % + 0,50 USD; 30 % si la venta llega por su escaparate | https://gumroad.com/help/article/76-license-keys · https://gumroad.com/pricing (2026-12-16) |
| **LicenseGate** | Sí, según su documentación | No encontrada | No encontrada | Gratis (acceso anticipado). Último cambio en su código: mayo de 2025 | https://docs.licensegate.io/ · https://github.com/DevLeoko/license-gate (2026-12-16) |
| **Creem** | **No**: exige clave (`x-api-key`) | — | — | 3,9 % + 0,40 USD | https://docs.creem.io/api-reference/endpoint/validate-license (2026-12-16) |

- **Para MercadoPago no encontramos ninguno que lo conecte directamente: el portero es necesario.**
- **Para Stripe sí hay atajos** (LicenseManager y LicenseSeat). A cambio, las licencias dependen de una empresa pequeña:
  si cierra o sube precios, afecta a compradores que ya pagaron.
- También se miraron Cryptlex (desde 100 USD/mes) y Devolens (699 €/mes): caros, y sin confirmar que validen sin clave.

---

## 6. Impuestos: ¿quién responde del IVA?

«Merchant of Record» (MoR) significa que, legalmente, **la pasarela es quien vende** al comprador final: ella cobra,
declara y paga el IVA de cada país. Sin MoR, eso le toca al constructor.

| Opción | ¿Quién responde del IVA? | Coste | Fuente (URL, fecha) |
|---|---|---|---|
| **Polar** | **Polar** (es MoR) | Incluido en su comisión | https://polar.sh/docs/merchant-of-record/introduction (2026-12-16) |
| **Stripe normal** | El constructor | Tarifa de pagos: en España, desde 1,5 % + 0,25 € con tarjeta europea | https://stripe.com/es/pricing (2026-12-16) |
| **Stripe + Stripe Tax** | El constructor. Stripe calcula y recauda el impuesto, pero registrarse, declarar y pagar sigue siendo cosa suya | +0,5 % por transacción, o planes desde 80 €/mes | https://docs.stripe.com/tax/how-tax-works · https://docs.stripe.com/tax/filing · https://stripe.com/es/tax/pricing (2026-12-16) |
| **Stripe Managed Payments** (novedad) | **Stripe** (es MoR) en más de 80 países, para productos digitales | **+3,5 %, que se suma a la tarifa de pagos** | https://docs.stripe.com/payments/managed-payments · https://docs.stripe.com/payments/managed-payments/eligibility · https://stripe.com/es/pricing (2026-12-16) |
| **MercadoPago** | El constructor, según lo leído: emite sus facturas. En México, MercadoPago le retiene parte de ISR e IVA | No se comparó su comisión por país | https://www.mercadopago.com.mx/blog/nuevas-retenciones-ventas-en-plataformas · https://www.mercadopago.com.mx/blog/rfc-generico-vs-rfc-propio (2026-12-16) |

- **Managed Payments** admite vendedores de 39 países: **España sí, Latinoamérica no**. Stripe revisa si el producto
  cumple y, en algunos casos, puede devolver el dinero al comprador durante los 60 días siguientes. En su documentación
  **no encontramos ninguna función de licencias**, así que no evita el portero.
- Que haya MoR no quita el impuesto sobre la renta o de sociedades del constructor: eso es siempre suyo.
- Esto resume lo que dicen las pasarelas; no es asesoría fiscal. Cada constructor debe confirmarlo con su gestor.

---

## Lo que ya no es exacto en la SPEC y en destinos.md

No se ha corregido nada: queda a decisión de Armando.

1. **`docs/SPEC.md` §12 y `docs/destinos.md` §2** dicen que Stripe y MercadoPago necesitan «un servidor **nuestro**». Con
   la opción C, el servidor es **del constructor**.
2. **`docs/destinos.md` §2** dice que Polar es «la única opción viable sin servidor». Ya no es exacto: Dodo Payments y
   Freemius también validan sin clave, y con Stripe existen LicenseManager y LicenseSeat.
3. **`docs/destinos.md` §2** menciona Stripe Managed Payments solo de pasada y no recoge que convierte a Stripe en MoR.
   Tampoco recoge la API nueva de MercadoPago (Orders).

**Aviso aparte, sobre lo que ya está publicado:** Polar ahora cambia de versión de API cada trimestre, y nuestro código no
indica cuál quiere, así que recibe siempre la vigente. El próximo cambio es en la primera semana de enero de 2027.
Comparadas las dos versiones, **la validación de licencias no se rompe**: solo añade datos a la respuesta. Conviene
decidir más adelante cómo vigilarlo. Fijar una versión tampoco es gratis: duran unos 9 meses y, una vez retirada, los
paquetes ya instalados dejarían de validar.
Fuente: https://polar.sh/docs/api-reference/versioning (2026-12-16)

---

## Resumen para decidir

**Plataforma por defecto: Cloudflare Workers con su base de datos D1.** Es la única de las cuatro que reúne todo: gratis
sin prohibición de vender que hayamos encontrado, sin pausa por inactividad en lo leído, base de datos incluida y un
botón que monta el portero y pide las claves al constructor. Pide a cambio un dominio propio para ir en serio.

**Segunda opción: una ruta dentro de su app Next.js**, para quien ya tenga una funcionando en un plan que permita vender.

| Situación del constructor | Recomendación |
|---|---|
| No tiene un motivo concreto para usar Stripe o MercadoPago | **Seguir con Polar**: sin portero y con el IVA resuelto |
| Quiere Stripe y está en España u otro país admitido | Portero + **Managed Payments** si no quiere ocuparse del IVA |
| Quiere Stripe y está en México o Brasil | Portero + Stripe normal; el IVA es cosa suya |
| Vende en Argentina, Brasil, Chile, Colombia, México, Perú o Uruguay con MercadoPago | Portero + MercadoPago **Orders**; los impuestos son cosa suya |
| Quiere Stripe sin mantener un portero | LicenseManager o LicenseSeat, aceptando depender de un tercero |

**Orden propuesto para programar:** primero el portero en Cloudflare con **Stripe en pago único**, después **MercadoPago
en pago único**, después la variante Next.js. Las suscripciones, al final: multiplican los avisos que hay que tratar, y
AX-Deploy hoy solo admite pago único.

### Lo que no se pudo verificar

- **Netlify:** si su contrato permite vender en el plan gratuito (el PDF no se pudo leer).
- **Cloudflare y Supabase:** no encontrar una prohibición de uso comercial no equivale a un permiso expreso. En
  Cloudflare se buscó en sus términos; en Supabase no se revisó el contrato.
- **Cloudflare:** que 10 ms de cálculo basten para el portero. Hay que medirlo.
- **MercadoPago:** sus términos legales (la página no se deja leer) y, por tanto, una frase literal que diga que no es
  MoR; la contradicción sobre los avisos de suscripciones; y las comisiones por país.
- **Keygen:** los precios de sus niveles pequeños. **Gumroad:** la confirmación expresa de que valida sin clave.
- **Todo lo anterior es lectura de documentación.** Nada se ha probado con una cuenta real.
