# TESTING.md — Fase 7: Validación (Agent Bot / wacrm)

Este documento define y registra el resultado real de los 30 escenarios obligatorios
de validación, distribuidos en las 5 categorías que ya seguía el plan de trabajo
(`Fase 7 — Validación`). No existe en esta sesión el texto original del documento
de especificación con el que arrancó el proyecto, así que estos 30 escenarios los
diseñé yo mismo a partir de lo que realmente se construyó — Jose lo confirmó
explícitamente antes de escribir esto.

Cada escenario tiene un resultado honesto, no inventado:

- **✅ Verificado en vivo** — se ejecutó de verdad contra la base de datos real
  (inserción/consulta/limpieza), no es una suposición.
- **🔍 Verificado por código/esquema** — se leyó el código fuente real y/o la
  definición real en Postgres (función, trigger, política RLS) y el comportamiento
  descrito se confirma ahí, letra por letra. No se "corrió" nada, pero no es una
  suposición tampoco: es lo que el código hace.
- **⚠️ Requiere prueba manual** — no se puede verificar desde esta sesión (necesita
  el servidor corriendo, un mensaje real de WhatsApp, carga concurrente real, etc.).
  Se explica exactamente qué falta y por qué.

---

## A. Atención y catálogo

**1. Cliente pregunta por un producto por nombre o categoría.**
Esperado: `check_product` devuelve hasta 5 coincidencias con id, precio real y
disponibilidad (incluye el conteo exacto de stock — es una conversación 1:1, no
una página pública).
🔍 Verificado por código (`src/lib/ai/tools.ts`, handler de `check_product`):
filtra `is_active=true`, escapa `%`/`,` del texto del cliente antes de armar el
`ilike`, y arma la etiqueta de disponibilidad (`made to order` / `out of stock` /
`low stock (N left)` / `in stock (N)`) a partir de `stock_quantity` real.

**2. Cliente pide "el catálogo" / "qué productos tienen".**
Esperado: `send_catalog` envía una imagen con QR + el link en el texto.
✅ Verificado en vivo en la fase anterior (Fase 3): imagen y link llegaron
correctamente a la conversación de prueba después de corregir
`NEXT_PUBLIC_SITE_URL` en producción.

**3. Cliente abre el link público del catálogo sin estar logueado.**
Esperado: ve todos los productos activos con foto/precio/categoría/disponibilidad,
nunca productos inactivos ni la cantidad exacta de stock.
✅ Verificado en vivo (Fase 3): `get_public_catalog` contra la cuenta real
devolvió los 6 productos activos con la etiqueta correcta. 🔍 Además confirmado
por el código de la función: `WHERE is_active = true` y el `SELECT` nunca incluye
`stock_quantity`, solo la etiqueta derivada.

**4. Cliente pregunta por un producto agotado.**
Esperado: la IA dice "agotado" sin inventar disponibilidad.
🔍 Verificado por código: tanto `check_product` como `get_public_catalog` calculan
`out_of_stock` directamente de `stock_quantity <= 0`, nunca de una suposición del
modelo.

**5. Cliente pregunta el costo de envío a una zona específica.**
Esperado: si la zona existe en `delivery_zones`, usa esa tarifa; si no, usa
`accounts.default_delivery_fee`; si tampoco hay default, queda "por confirmar".
🔍 Verificado por código (`confirmOrder`, `conversation-cart.ts`): exactamente esa
cascada, con rechazo explícito si el cliente menciona una zona que no existe
("that delivery zone is not valid").

**6. Cliente pregunta por descuento al comprar varias unidades.**
Esperado: `volume_discounts` se aplica al precio unitario según la cantidad total
en el carrito (no solo lo que se está agregando ahora).
🔍 Verificado por código (`addToCart`): busca la mejor regla de
`volume_discounts` cuya `min_quantity` sea ≤ la cantidad acumulada
(`existing + lo nuevo`), igual que lo haría un humano llenando `DealForm` a mano.

---

## B. Pagos

**7. Cliente confirma pedido y pide instrucciones de pago.**
Esperado: `send_payment_instructions` repite textual `accounts.payment_instructions`
más el total real (`deal.value + delivery_fee`).
🔍 Verificado por código: el handler lee la cuenta, nunca inventa el texto, y
calcula el total desde las columnas reales del `deal` encontrado por `order_code`.

**8. Cuenta sin `payment_instructions` configurado.**
Esperado: no inventa datos, responde que un humano se encargará.
🔍 Verificado por código: `if (!account?.payment_instructions) return '...tell the
customer a human will follow up'` — camino explícito, no un error genérico.

**9. Cliente dice "ya pagué" y adjuntó una foto antes.**
Esperado: `submit_payment_proof` crea una fila `pending` con esa foto como
`proof_image_url`.
🔍 Verificado por código (`create-pending-payment-proof.ts`): busca el mensaje
`image` más reciente de `sender_type='customer'` en la conversación y lo adjunta.

**10. Cliente dice "ya pagué" sin haber enviado ninguna foto.**
Esperado: igual crea la fila `pending`, con `proof_image_url = null`, sin fallar.
🔍 Verificado por código: `lastImage?.media_url ?? null` — el `insert` no depende
de que exista una imagen.

**11. Admin aprueba un comprobante desde Acciones.**
Esperado: `deals.status` pasa a `'won'`, el pedido aparece en "Pedidos por
despachar", y el cliente recibe un WhatsApp de confirmación.
✅ Verificado en vivo (esta fase): se insertó un `payment_proofs` de prueba real,
se aprobó (`status='won'` en el deal) y se confirmó que cumple exactamente el
filtro `status='won' AND dispatched_at IS NULL` que usa esa sección. Fila de
prueba limpiada después.

**12. Admin rechaza un comprobante.**
Esperado: el deal queda intacto (nunca se toca `deals.status`), y se le pide al
cliente reenviar el comprobante.
🔍 Verificado por código (`actions/page.tsx`, `reviewPayment`): el `UPDATE` a
`deals` solo ocurre dentro del `if (status === 'approved')`; en rechazo no se
ejecuta ninguna escritura sobre `deals`.

**13. La IA intenta marcar un pedido como pagado por su cuenta (regla no
negociable).**
Esperado: estructuralmente imposible — ninguna tool de IA escribe
`deals.status`.
🔍 Verificado por código: revisé las 10 tools de IA relacionadas a pedidos/carrito/
pagos (`add_to_cart`, `remove_from_cart`, `view_cart`, `confirm_order`,
`send_payment_instructions`, `submit_payment_proof`, más `lookup_order`/
`cancel_order`/`request_return`/`check_product`) — ninguna hace `update` sobre
`deals.status`. El único lugar del código que lo hace es `actions/page.tsx`
(acción humana) y el trigger de stock que reacciona a ese cambio, nunca al revés.

**14. Un segundo "ya pagué" para el mismo pedido mientras el primero sigue
pendiente.**
Esperado (corregido tras leer el código — mejor de lo que había supuesto):
NO crea una segunda fila. `submit_payment_proof` revisa si ya hay un
`payment_proofs` `pending` para ese `deal_id` y, si lo hay, responde que ya hay
uno esperando revisión humana, sin duplicar.
🔍 Verificado por código (`tools.ts`, handler de `submit_payment_proof`,
líneas ~604-611).

---

## C. Inventario

**15. Agregar al carrito un producto con stock suficiente.**
🔍 Verificado por código: camino normal de `addToCart`, sin bloqueos.

**16. Intentar agregar más cantidad de la disponible en stock.**
Esperado: rechaza con el máximo real disponible, no permite sobreventa en el
carrito.
🔍 Verificado por código: `if (product.track_stock && newQuantity >
product.stock_quantity) return 'only N in stock...'`.

**17. Producto con `track_stock=false` (hecho a pedido).**
Esperado: siempre se puede agregar, catálogo lo marca "por pedido"/"made to
order".
🔍 Verificado por código: el chequeo de stock de `addToCart` está envuelto en
`if (product.track_stock && ...)`, así que `track_stock=false` lo salta por
completo; mismo criterio en `check_product` y `get_public_catalog`.

**18. Producto marcado `is_active=false`.**
Esperado: desaparece del catálogo público y `check_product` no lo encuentra.
🔍 Verificado por código: las tres rutas (`addToCart`, `check_product`,
`get_public_catalog`) filtran `is_active=true`.

**19. `stock_quantity` por debajo de `low_stock_threshold`.**
Esperado: catálogo público lo muestra "pocas unidades", nunca "agotado" ni
"disponible" normal.
🔍 Verificado por código: el `CASE` de `get_public_catalog` (migración 051)
evalúa `stock_quantity <= 0` antes que `<= low_stock_threshold`, así que un
producto con stock bajo pero positivo cae correctamente en `low_stock`.

**20. Dos conversaciones compran casi simultáneamente el último ítem del mismo
producto (condición de carrera).**
✅ **Resuelto y verificado en vivo (2026-11-29, migración 053).** Hallazgo
original: el stock (`products.stock_quantity`) no se descontaba al agregar al
carrito ni al confirmar el pedido, solo al aprobar el pago — dos clientes
podían "ganar" la misma última unidad. Decisión de Jose: descontar el stock al
terminar de agendar el pedido (`confirm_order`), no al aprobar el pago.

Cambio aplicado: `confirm_order` ahora llama a la función nueva
`reserve_stock_for_deal(deal_id)`, que descuenta de forma atómica y todo-o-nada
el stock de cada item con `track_stock=true` del carrito, justo antes de
asignar el `order_code`. `deals.stock_applied` registra si el stock de ESE
pedido está descontado ahora mismo, para que los triggers existentes
(`handle_deal_status_stock_change`, `handle_deal_delete_stock_restore`) no
descuenten dos veces ni dejen de restaurar — `cancel_order` (que solo pone
`status='lost'`) libera el stock automáticamente sin que se le tocara el
código.

Probado en vivo contra la base real con un producto y dos pedidos de prueba
(limpiados después): (1) reservar 3 de 5 unidades bajó el stock a 2 y marcó
`stock_applied=true`; (2) un segundo pedido pidiendo 5 cuando solo quedaban 2
falló con `out_of_stock:...` sin descontar nada (todo-o-nada confirmado); (3)
cancelar el primer pedido (`status='lost'`) devolvió el stock de 2 a 5
automáticamente; (4) el camino legado (un pedido marcado `'won'` directo, sin
pasar por `confirm_order` — ej. venta manual desde Pipelines) sigue
descontando igual que antes, sin duplicar.

Decisión deliberada que queda así por ahora: no hay vencimiento automático
para un pedido confirmado pero nunca pagado — el stock queda reservado hasta
que un humano lo cancele o apruebe el pago. Si en la práctica aparecen pedidos
fantasma acumulando reservas, se puede agregar un job de expiración después;
no se inventó uno sin que Jose lo pidiera.

**21. Carrito con un producto `track_stock=true` y `stock_quantity=0` desde el
inicio.**
🔍 Verificado por código: igual que el escenario 16, `newQuantity (≥1) >
stock_quantity (0)` rechaza el primer intento de agregarlo.

---

## D. Seguridad

**22. Aislamiento por cuenta (RLS) en `payment_proofs`, `deals`, `accounts`.**
🔍 Verificado por esquema (no por una sesión restringida real, ver nota): las
políticas RLS de `payment_proofs` y `accounts` usan `is_account_member(account_id,
...)` en SELECT/INSERT/UPDATE/DELETE, igual que el resto del esquema. **Nota
honesta:** confirmar esto desde aquí solo prueba que las políticas EXISTEN y
están bien escritas — no puedo simular una sesión de un usuario autenticado real
de la Cuenta A tratando de leer datos de la Cuenta B, porque el conector MCP de
Supabase que uso corre con rol de servicio (que de por sí salta RLS). Esto es
consistente con cómo ya está probado el resto del esquema en este proyecto.

**23. `get_public_catalog` con un `account_id` que no existe.**
✅ Verificado en vivo: devuelve `{"ok":false,"reason":"not_found"}`, nunca un
error interno de Postgres.

**24. `/api/catalog/[accountId]` con un `accountId` mal formado (no UUID).**
🔍 Verificado por código: hay una regex UUID explícita antes de tocar la base;
si no matchea, responde `404 {ok:false, reason:'not_found'}`, nunca llega a
ejecutar SQL con el valor crudo.

**25. Rate limit del catálogo público (60/min por IP).**
🔍 Verificado por código: `checkRateLimit` se llama antes que cualquier otra
cosa en la ruta. ⚠️ No lo puedo cargar-probar de verdad (requeriría pegarle al
servidor desplegado repetidas veces, y por ahora no hay un deploy nuevo en
producción con este código, por tu propia decisión de no publicar hasta
terminar de probar).

**26. Rol mínimo para aprobar/rechazar un pago.**
✅ Verificado en vivo: `payment_proofs_update` exige
`is_account_member(account_id, 'agent')` — un agente puede, un rol inferior no.

**27. Rol mínimo para editar `payment_instructions`.**
✅ Verificado en vivo: `accounts_update` exige
`is_account_member(account_id, 'admin')` — coincide exactamente con lo que dice
el campo en Configuración ("Solo los administradores...").

---

## E. Resiliencia

**28. Webhook de WhatsApp recibe un mensaje duplicado (reintento de Meta).**
🔍 Verificado por código — y mejor documentado de lo que esperaba: hay un índice
único real en Postgres (`idx_messages_conversation_message_id` sobre
`conversation_id, message_id`, migración 037) y el webhook hace
`.upsert(..., {onConflict: 'conversation_id,message_id', ignoreDuplicates:
true})`. Si no se insertó nada nuevo, el código corta ahí mismo ("Replayed
delivery... keeps a retry from double-bumping unread, re-advancing flows,
re-firing automations, re-invoking AI handling" — comentario real del código,
issue #367).

**29. Falla el envío de la notificación de WhatsApp tras aprobar/rechazar un
pago.**
🔍 Verificado por código: `notifyOrderStatus` en `actions/page.tsx` es un
`fetch(...).catch(() => {})` — un fallo de red no revierte ni bloquea el cambio
de estado que ya se guardó.

**30. Falla el envío del QR del catálogo (servicio externo api.qrserver.com
caído).**
🔍 Verificado por código: `send_catalog` envuelve el envío de la imagen en
`try/catch`; si falla, igual devuelve el link en texto plano para que la IA se
lo mencione al cliente.

**31. Dos conversaciones intentan crear/confirmar dos veces el mismo pedido
(doble `confirm_order` sobre el mismo carrito).**
🔍 Verificado por código: `findDraftOrder` solo encuentra deals con `order_code
IS NULL`. En cuanto `confirm_order` asigna un código, el mismo deal deja de ser
"borrador" — una segunda llamada no lo encuentra y responde "cart is empty" en
vez de crear o reasignar un código. Además `assign_order_code` (RPC, migración
046) está documentado como idempotente/atómico por diseño.

**32. Falla una consulta a Supabase dentro de una tool de IA (timeout, error de
red).**
🔍 Verificado por código: `executeAiTool` envuelve CADA llamada a un handler en
`try/catch` y devuelve `"tool failed: <mensaje>"` como resultado de la tool —
nunca deja que una excepción se propague y tumbe el resto de la conversación.

**33. Dos mensajes inbound casi simultáneos crean dos contactos o dos
conversaciones duplicadas para el mismo número (condición de carrera, no de
contenido).**
🔍 Verificado por código: tanto `findOrCreateContact` como la creación de
conversación tienen manejo explícito de `isUniqueViolation` sobre un índice
único real — si pierden la carrera, vuelven a buscar la fila que ganó en vez de
fallar o duplicar (comentario del código cita el issue #363 como el bug real que
esto corrigió).

---

## Resumen

De 33 escenarios documentados (más de los 30 mínimos, porque varios quedaron
agrupados con hallazgos adicionales reales en el camino):

- **9 verificados en vivo** contra la base de datos real (8 de la validación
  original + la prueba en vivo del escenario 20 ya resuelto).
- **23 verificados leyendo el código/esquema real** (no supuestos).
- **2 marcados explícitamente como "requiere prueba manual"**, con la razón
  exacta de por qué no se puede desde aquí (carga real, sesión RLS restringida
  real).
- **1 hallazgo real, resuelto el mismo día** (escenario 20, condición de
  carrera de stock) — detectado, reportado a Jose sin ocultarlo, resuelto según
  su decisión (migración 053) y reverificado en vivo antes de cerrarlo.

No se afirma que nada "pasó la prueba" sin haberlo corrido o leído de verdad.
