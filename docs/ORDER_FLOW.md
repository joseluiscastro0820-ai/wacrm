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

### 3. El catálogo público no tiene forma de volver a WhatsApp — detectado, NO corregido

`/catalog/[accountId]` es de solo lectura por diseño (decisión ya documentada
en el propio código: comprar sigue siendo siempre conversacional). Pero la
página no tiene ningún link ni botón para volver a escribirle al negocio —
si alguien abre el link más tarde (no desde el chat activo) o se lo reenvía a
otra persona, no hay forma de pedir desde ahí sin buscar el número de
WhatsApp del negocio por su cuenta.

No lo arreglé porque el número de WhatsApp público del negocio no está
guardado en ningún lado en un formato usable para un link `wa.me` (la tabla
`whatsapp_config` solo tiene el `phone_number_id` interno de Meta y el
access token, ambos no sirven ni son para mostrar). Agregar esto significa
una funcionalidad nueva de verdad (un campo de "WhatsApp público para
mostrar" + ajuste de Settings), no una conexión de algo que ya existe — por
eso quedó como hallazgo para que decidas, no como arreglo silencioso.

### 4. Tope de 3 pasos de herramientas por respuesta — verificado, no es un bug

`MAX_TOOL_STEPS = 3` en `generate.ts` limita cuántas tools puede encadenar la
IA en una sola respuesta antes de ceder a un humano (`[[HANDOFF]]`). Un
pedido de varios ítems en un solo mensaje ("dame 2 audífonos y 1 cargador y
confírmamelo") podría necesitar 4 pasos (`check_product` + 2×`add_to_cart` +
`confirm_order`) y tocar el límite. Esto es una salvaguarda deliberada
documentada en el propio código (evita que un modelo o una tool en loop se
cuelgue para siempre) y su resultado ante el límite es un *handoff* seguro a
un humano, no un error ni un pedido a medias — así que no se tocó.
