# ARCHITECTURE — Agent Bot

Mapa técnico de las piezas que componen Agent Bot dentro de `wacrm`. Para el
flujo de negocio, ver `docs/SALES_FLOW.md`; este documento es sobre código y
esquema.

## Stack (heredado de wacrm, nada nuevo)

Next.js (App Router) + TypeScript + Tailwind, Supabase (Postgres + Auth +
Storage), WhatsApp Business Cloud API, proveedores de IA "bring your own
key" (OpenAI/Anthropic/Gemini, cifrado AES-256 por cuenta), Vercel con
deploy automático al hacer push a `main`.

## Módulos de código

```
src/lib/ai/
  tools.ts              — definición + handlers de las tools de IA (catálogo,
                           pedidos, pagos, post-venta; ver tabla en SALES_FLOW.md)
  generate.ts            — orquesta la llamada al modelo, MAX_TOOL_STEPS=3
  auto-reply.ts           — dispatch de cada mensaje entrante a la IA; nunca
                           lanza (owns its try/catch) — si el dispatch falla
                           de verdad, pausa el bot en esa conversación y
                           avisa al dueño (WhatsApp + push), corregido
                           2026-11-30
  handoff.ts              — cede la conversación a un humano
  evaluate.ts              — guardrail evaluador de la respuesta del modelo

src/lib/deals/
  conversation-cart.ts     — add/remove/view/confirm_order sobre `deal_items`
  dispatch-terms.ts        — aviso de política de envío (una vez por pedido),
                           con variante cliente (browser) y servidor
  order-code.ts            — formato de order_code
  orders-pipeline.ts        — auto-creación del pipeline "Pedidos" si falta

src/lib/payments/
  create-pending-payment-proof.ts  — fila comprobante pendiente

src/lib/returns/
  create-pending-return.ts         — fila solicitud de devolución

src/app/(dashboard)/actions/page.tsx   — Acciones: pagos, fulfillment, devoluciones, handoffs
src/app/(dashboard)/pipelines/page.tsx — Kanban (solo stage_id)
src/components/pipelines/deal-form.tsx — edición manual + marcar ganado/perdido
src/app/catalog/[accountId]/            — catálogo público de solo lectura + carrito wa.me
src/app/api/catalog/[accountId]/        — RPC get_public_catalog expuesta, rate-limited por IP
```

## Esquema (tablas clave, además de las ya documentadas de wacrm)

- `products` — catálogo: nombre, precio, categoría, descripción, stock,
  `low_stock_threshold`, `image_url` (migración 049) + bucket
  `product-images`.
- `deal_items` — ítems de un pedido (`deals`).
- `delivery_zones` / `volume_discounts` — tarifas y descuentos.
- `payment_proofs` (migración 052) — comprobantes, `pending`/`approved`/`rejected`.
- `returns` — devoluciones, mismo patrón.
- `whatsapp_config.display_phone_number` (migración 054) — número público
  para el botón `wa.me` del catálogo.
- `deals.dispatch_terms_sent_at` / `in_process_at` / `dispatched_at` /
  `order_code` / `stock_applied` — ver `docs/SALES_FLOW.md` para el detalle
  de cada campo.

RLS por cuenta en todas las tablas relevantes (patrón ya existente en
wacrm). Migración 053 hace el descuento/reserva de stock atómica y
todo-o-nada en `confirm_order`.

## Independencia de Servi POS

Dos proyectos Supabase distintos (`qaxiljvzappotizoasdj` para wacrm,
`gvkhyzjrekhnzjqshhgp` para Servi POS/Alaska Ice). Sin sincronización de
datos — decisión de producto, no limitación técnica. Comparten solo el
patrón de diseño del bucket de storage con RLS por cuenta.

## Multi-tenant: soportado por esquema, no usado en producción

El esquema soporta varias cuentas (`account_id` en todas las tablas
relevantes), pero el uso real hoy es una sola cuenta/negocio por instancia
de wacrm (confirmado con Jose, 2026-11-30). No asumir que hay varias cuentas
activas simultáneamente al diseñar algo nuevo, salvo que eso cambie.

## Resiliencia (ver `docs/TESTING.md`, sección Resiliencia)

- Reintentos duplicados del webhook de Meta deduplicados por `message_id`
  único (issue #367).
- Cada tool de IA aislada con su propio try/catch.
- Notificaciones al cliente son siempre fire-and-forget: un fallo de
  WhatsApp nunca revierte ni bloquea el cambio de estado que ya ocurrió.
- `dispatchInboundToAiReply` nunca lanza — ver `auto-reply.ts` arriba.

## Pendiente / en evaluación

- Integración con Google Calendar real (OAuth por cuenta) para agendar
  entregas/citas — pedida por Jose el 2026-11-30, alcance exacto (qué se
  agenda) todavía sin definir del todo.
