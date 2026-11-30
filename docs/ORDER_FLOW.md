# Flujo de punta a punta — Agent Bot (wacrm)

Este documento mapea el ciclo completo de un pedido, desde el primer mensaje
del cliente hasta la entrega o una devolución, y deja constancia de qué se
verificó y qué quedó pendiente. Se escribió para la Fase 3 ("conectar el
flujo de catálogo → carrito con el resto del ciclo de 22 pasos del
documento"), cuyo documento original de 22 pasos no estaba disponible en esta
sesión (se buscó en el repo, no apareció — mismo caso que los 30 escenarios de
la Fase 7). Con autorización de Jose, el flujo se reconstruyó y verificó
revisando directamente el código y el esquema real, no un documento externo.

## 1. Descubrimiento

1. El cliente escribe al WhatsApp del negocio. El webhook (`/api/whatsapp/webhook`)
   crea o encuentra el contacto/conversación (con manejo explícito de
   condiciones de carrera — issue #363 — y deduplicación de reintentos de Meta
   por `message_id` — issue #367).
2. La IA responde automáticamente. Si el cliente pregunta por un producto,
   usa `check_product` (lectura, nunca inventa precio/stock). Si pide "el
   catálogo"/"la lista", usa `send_catalog`: envía una imagen QR + link a
   `/catalog/[accountId]`, una página pública de solo lectura (sin login,
   sin carrito — el carrito sigue siendo siempre la conversación).

## 2. Carrito

3. `add_to_cart` agrega un producto al pedido en curso (un `deal` borrador por
   conversación, `source='ai_cart'`, sin `order_code` todavía). Valida stock
   real, aplica descuentos por volumen.
4. `remove_from_cart` / `view_cart` ajustan o recapitulan antes de confirmar.

## 3. Confirmación del pedido

5. `confirm_order`:
   - Reserva el stock de cada ítem de forma atómica y todo-o-nada
     (`reserve_stock_for_deal`, migración 053 — ver más abajo, "Hallazgo y
     arreglo de esta sesión").
   - Calcula el costo de envío (zona elegida o tarifa por defecto de la
     cuenta).
   - Asigna el `order_code` (ej. "AF-0001") — el único identificador que el
     cliente usará de ahí en adelante.
   - **Nuevo en esta sesión:** mueve el pedido a la etapa del pipeline
     marcada `send_dispatch_terms` (normalmente "Confirmado") y dispara el
     aviso de política de envío/cancelación una sola vez — ver hallazgo
     abajo.
   - Nunca marca el pedido como pagado ni "ganado".

## 4. Pago

6. `send_payment_instructions` relé verbatim las instrucciones de pago
   configuradas por el negocio (nunca inventa datos bancarios).
7. `submit_payment_proof` solo FILA un comprobante pendiente (ya revisa que no
   haya otro pendiente para el mismo pedido, y que el pedido no esté ya
   pagado).
8. Un humano aprueba o rechaza desde Acciones → "Pagos por revisar". Aprobar
   es el ÚNICO lugar del código que pone `deals.status='won'`. Esto notifica
   al cliente por WhatsApp y hace que el pedido aparezca en "Pedidos por
   despachar".

## 5. Preparación y despacho

9. Un humano marca "en proceso" y "despachado" desde Acciones — ambas acciones
   ya notificaban al cliente por WhatsApp (verificado, sin cambios
   necesarios).

## 6. Post-venta

10. El cliente puede `lookup_order` (consultar estado), `cancel_order` (si no
    se ha despachado — libera el stock reservado automáticamente, migración
    053) o `request_return` (solo FILA la solicitud).
11. Un humano aprueba o rechaza la devolución desde Acciones. Aprobar
    restaura el stock del ítem devuelto (trigger `returns_stock_on_approval`,
    independiente del stock reservado del pedido). **Nuevo en esta sesión:**
    esto ahora también notifica al cliente (antes era silencioso — ver
    hallazgo abajo).

---

## Hallazgos de esta sesión (y qué se corrigió)

### 1. El aviso de política de envío nunca llegaba a un pedido creado por la IA — corregido

La etapa "Confirmado" del pipeline (la única con `send_dispatch_terms=true`,
confirmado en la cuenta real de Jose) solo se activaba cuando un HUMANO movía
la tarjeta en el kanban o guardaba el formulario de pedido a mano. `confirm_order`
nunca cambiaba la etapa del pedido — se quedaba para siempre en "Nuevo
pedido", así que ningún pedido creado por la IA (es decir, ningún pedido real
del flujo conversacional) disparaba jamás ese aviso.

Arreglado: `confirm_order` ahora mueve el pedido a la etapa marcada
`send_dispatch_terms` de su mismo pipeline (si existe) y dispara el aviso,
reusando exactamente la misma lógica de elegibilidad (`checkDispatchTermsEligible`
en `src/lib/deals/dispatch-terms.ts`) que ya usaba el camino manual — solo se
agregó una variante (`maybeSendDispatchTermsServer`) que envía el mensaje
directo vía `sendMessageToConversation` en vez de pegarle a la ruta HTTP
autenticada (que no funciona sin una sesión humana ni con una URL relativa
desde el servidor).

**Verificado:** `tsc`, lint y build sin errores; confirmado contra el esquema
real que la cuenta de Jose tiene exactamente una etapa "Confirmado" con el
flag en `true`, y que el nombre calza con el matching case-insensitive del
código. **No se verificó enviando un mensaje real de WhatsApp** — eso
habría significado mandarle un mensaje de verdad a un contacto, y no se hace
sin tu autorización explícita. El próximo pedido real que pase por
`confirm_order` será la primera prueba en vivo end-to-end; si preferís
probarlo antes con un contacto de prueba tuyo, decime y lo hacemos juntos.

### 2. Las devoluciones aprobadas/rechazadas no avisaban al cliente — corregido

`reviewPayment`, `markInProcess` y `markDispatched` (en Acciones) ya
notificaban al cliente por WhatsApp al cambiar de estado. `reviewReturn` era
la única excepción: aprobar o rechazar una devolución solo actualizaba la
base y mostraba un toast al agente — el cliente se quedaba sin saber el
resultado de su propia solicitud.

Arreglado: `reviewReturn` ahora llama al mismo `notifyOrderStatus` que ya
usan las otras acciones, con el `order_code` cuando está disponible.

**Verificado:** `tsc`, lint y build sin errores. Mismo caso que arriba: no se
disparó un mensaje real de WhatsApp durante la prueba.

### 3. El catálogo público no tiene forma de volver a WhatsApp — detectado, corregido (2026-11-30)

`/catalog/[accountId]` es de solo lectura por diseño (decisión ya documentada
en el propio código: comprar sigue siendo siempre conversacional). Pero la
página no tiene ningún link ni botón para volver a escribirle al negocio —
si alguien abre el link más tarde (no desde el chat activo) o se lo reenvía a
otra persona, no hay forma de pedir desde ahí sin buscar el número de
WhatsApp del negocio por su cuenta.

**Actualización 2026-11-30:** resuelto. Se agregó `whatsapp_config.display_phone_number`
(migración `054_catalog_cart_whatsapp_number.sql`) — el número público para
mostrar, separado a propósito del `phone_number_id`/access token internos de
Meta (que nunca deben exponerse). El catálogo público ahora tiene un carrito
de selección: el visitante marca cantidades y un botón arma el mensaje y
abre `wa.me` directo a ese número — el pedido real se sigue confirmando
siempre dentro de la conversación de WhatsApp, nada se procesa desde la
página web.

### 4. Tope de 3 pasos de herramientas por respuesta — verificado, no es un bug

`MAX_TOOL_STEPS = 3` en `generate.ts` limita cuántas tools puede encadenar la
IA en una sola respuesta antes de ceder a un humano (`[[HANDOFF]]`). Un
pedido de varios ítems en un solo mensaje ("dame 2 audífonos y 1 cargador y
confírmamelo") podría necesitar 4 pasos (`check_product` + 2×`add_to_cart` +
`confirm_order`) y tocar el límite. Esto es una salvaguarda deliberada
documentada en el propio código (evita que un modelo o una tool en loop se
cuelgue para siempre) y su resultado ante el límite es un *handoff* seguro a
un humano, no un error ni un pedido a medias — así que no se tocó.

### 5. Marcar un pedido "ganado"/"cancelado" a mano desde el formulario no avisaba al cliente — corregido (2026-11-30, Fase 5)

Investigación del alcance de "Fase 5 — notificaciones automáticas": no hay
triggers a nivel de base de datos para ningún aviso al cliente (confirmado
consultando `pg_trigger`/`pg_get_triggerdef` sobre `deals`, `returns`,
`payment_proofs`) — todo aviso es código de aplicación, atado a una acción
con nombre específico. Revisando cada lugar donde `deals.status` puede
cambiar (`src/app/(dashboard)/pipelines/page.tsx`, `src/components/pipelines/deal-form.tsx`,
`src/app/(dashboard)/actions/page.tsx`, `src/lib/automations/engine.ts`), se
encontró uno real: `handleStatusChange` en `deal-form.tsx` (los botones
"Marcar ganado"/"Marcar perdido"/"Reabrir" del formulario de pedido) escribía
`deals.status` directo y nunca avisaba al cliente — a diferencia de
`reviewPayment`, `markInProcess`, `markDispatched` y `reviewReturn`, que sí lo
hacían. Mover la tarjeta en el Kanban (drag-and-drop) **no** es un gap: solo
cambia `stage_id`, nunca `status`/`in_process_at`/`dispatched_at`, así que no
dispara ningún efecto de negocio por sí solo.

Arreglado: `handleStatusChange` ahora notifica al cliente por WhatsApp para
"won" y "lost" (reabrir sigue en silencio, igual que antes), reusando el
mismo patrón `fetch("/api/whatsapp/send", ...)` que ya usan las demás
acciones.

**Verificado:** `tsc --noEmit` y `npm run lint` sin errores nuevos (mismas 64
advertencias preexistentes). No se probó con un envío real de WhatsApp.
