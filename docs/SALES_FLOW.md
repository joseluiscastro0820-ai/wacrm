# SALES_FLOW — Agent Bot

Resumen técnico del flujo de ventas automatizado por WhatsApp (Agent Bot),
pensado para quien toque este código. El mapeo completo, paso a paso y con
los hallazgos de cada sesión, vive en `docs/ORDER_FLOW.md` — este documento
es el resumen de referencia rápida; no lo duplica.

## Qué es y qué no es

Agent Bot no es un proyecto aparte: es el conjunto de tools de IA y de UI
dentro de `wacrm` que permite a un cliente completar una compra de punta a
punta por WhatsApp — catálogo → carrito → pedido → pago → despacho — sin que
un humano tenga que escribir cada paso a mano. Vive sobre la estructura de
CRM que ya existía (`deals`, `pipelines`, `contacts`, `conversations`).

## Los 4 bloques de tools de IA

Todas en `src/lib/ai/tools.ts`, salvo donde se indica:

| Tool | Qué hace | Qué nunca hace |
|---|---|---|
| `check_product` / `send_catalog` | Consulta stock/precio real; envía QR+link al catálogo público | Inventar precio o stock |
| `add_to_cart` / `remove_from_cart` / `view_cart` / `confirm_order` (`src/lib/deals/conversation-cart.ts`) | Arma el pedido sobre un `deal` borrador (`source='ai_cart'`); `confirm_order` reserva stock, asigna `order_code`, mueve la etapa y dispara el aviso de política de envío | Marcar el pedido pagado o "ganado" |
| `send_payment_instructions` / `submit_payment_proof` | Repite textual las instrucciones de pago configuradas; fila un comprobante pendiente | Confirmar un pago por su cuenta |
| `lookup_order` / `cancel_order` / `request_return` | Post-venta: consultar, cancelar (si no despachado) o pedir devolución | Aprobar su propia devolución |

## La regla no negociable

**Ningún tool de IA escribe `deals.status`.** Solo dos caminos humanos lo
hacen: aprobar un comprobante de pago desde Acciones (`status='won'`), o el
botón "Marcar ganado/perdido" del formulario de pedido
(`src/components/pipelines/deal-form.tsx`). Antes de tocar cualquier tool de
pedidos/pagos, confirmar que esta regla se mantiene — ver `docs/PAYMENTS.md`.

## Dónde vive cada pieza de estado

- `deals` + `deal_items` — el pedido y sus ítems.
- `deals.order_code` — el único identificador que ve el cliente (formato
  "AF-0001", asignado por la RPC `assign_order_code`).
- `deals.status` — `open` (pedido en curso o pendiente de pago) / `won`
  (pagado, confirmado por un humano) / `lost` (cancelado).
- `deals.in_process_at` / `dispatched_at` — fulfillment, solo se escriben
  desde Acciones (`markInProcess` / `markDispatched`).
- `deals.stage_id` — posición visual en el Kanban de Pipelines. **No** está
  acoplada a `status`/fulfillment: mover una tarjeta en el Kanban nunca
  cambia esos otros campos ni dispara pago/despacho automáticamente (ver
  hallazgo 5 en `docs/ORDER_FLOW.md`).
- `payment_proofs` — comprobantes (migración 052), `pending`/`approved`/`rejected`.
- `returns` — solicitudes de devolución, mismo patrón de revisión humana.

## Catálogo: independiente de Servi POS

El catálogo de Agent Bot (`products`, `/catalog/[accountId]`) y el inventario
de Servi POS son dos proyectos Supabase distintos
(`qaxiljvzappotizoasdj` / `gvkhyzjrekhnzjqshhgp`), sin sincronización de
datos en vivo — decisión confirmada con Jose, no un hueco pendiente. Solo
comparten el mismo patrón de diseño (bucket de storage con RLS por cuenta).

## Catálogo público y vuelta a WhatsApp

`/catalog/[accountId]` es de solo lectura (sin login, sin pago) — comprar
sigue siendo siempre conversacional. Desde el 2026-11-30 tiene un carrito de
selección con un botón que arma el mensaje y abre `wa.me` directo al número
público de la cuenta (`whatsapp_config.display_phone_number`, migración 054)
— ver `docs/ORDER_FLOW.md`, hallazgo 3.

## Notificaciones al cliente — dónde están, cómo agregar una nueva

No hay triggers de base de datos para avisos al cliente — todo es código de
aplicación atado a una acción con nombre específico (confirmado consultando
`pg_trigger` sobre `deals`/`returns`/`payment_proofs`). Los puntos que sí
avisan hoy:

- `confirm_order` → aviso de política de envío (una sola vez por pedido).
- Aprobar/rechazar pago (Acciones) → confirma o pide reenviar comprobante.
- Marcar en proceso / despachado (Acciones) → avisa el cambio.
- Aprobar/rechazar devolución (Acciones) → avisa el resultado.
- Marcar ganado/perdido a mano (formulario de pedido) → avisa el resultado
  (corregido 2026-11-30, ver `docs/ORDER_FLOW.md` hallazgo 5).

Si se agrega un nuevo lugar donde `deals.status`/`in_process_at`/`dispatched_at`
pueda cambiar, hay que agregar el aviso ahí mismo — reusar el patrón
fire-and-forget `fetch("/api/whatsapp/send", ...)` que ya usan todos los
puntos de arriba (nunca bloquea ni revierte el cambio de estado si el envío
falla).

## Salvaguardas deliberadas (no son bugs)

- `MAX_TOOL_STEPS = 3` (`src/lib/ai/generate.ts`): tope de tools encadenadas
  por respuesta; al llegar al límite, cede a un humano (`[[HANDOFF]]`) en vez
  de fallar o dejar el pedido a medias.
- Reintentos duplicados del webhook de Meta: deduplicados por `message_id`
  (issue #367).
- Doble `confirm_order` sobre el mismo carrito: no duplica el pedido.

## Ver también

- `docs/ORDER_FLOW.md` — flujo completo paso a paso + hallazgos por sesión.
- `docs/PAYMENTS.md` — regla de pago en detalle.
- `docs/ORDER_MANAGEMENT.md` — qué puede hacer un agente desde Acciones y Pipelines.
- `docs/TESTING.md` — los 33 escenarios de validación.
- `docs/GUIA_CATALOGO_PEDIDOS.md` — guía operativa en lenguaje no técnico para el dueño del negocio.
