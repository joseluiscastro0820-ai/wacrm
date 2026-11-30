# ORDER_MANAGEMENT — Agent Bot

Qué puede hacer un agente humano con un pedido de Agent Bot, desde dónde, y
qué dispara cada acción. Complementa `docs/SALES_FLOW.md` y
`docs/PAYMENTS.md`.

## Las tres superficies desde donde se toca un pedido

### 1. Acciones (`/actions`) — el día a día operativo

La única superficie pensada para moverse rápido desde el celular. Cada
acción aquí ya dispara su aviso correspondiente al cliente por WhatsApp:

- **Pagos por revisar** — aprobar/rechazar comprobante (ver `PAYMENTS.md`).
- **Pedidos por despachar** (`deals.status='won'` y `dispatched_at IS NULL`)
  — "Marcar en proceso" (`in_process_at`) y "Marcar despachado"
  (`dispatched_at`, y retroactivamente `in_process_at` si se saltó ese paso).
- **Devoluciones pendientes** — aprobar/rechazar; aprobar restaura el stock
  del ítem devuelto (trigger `returns_stock_on_approval`, independiente del
  stock reservado del pedido).
- **Handoffs de IA** — conversaciones donde el bot se pausó (por guardrail o
  por un fallo real de la IA, ver más abajo) y necesitan un humano.

### 2. Pipelines (`/pipelines`) — el Kanban visual

Pensado para ver el estado general y reordenar, no para operar pagos o
despachos. Mover una tarjeta de columna **solo cambia `deals.stage_id`**
(la posición visual) — nunca `status`, `in_process_at` ni `dispatched_at`, y
por lo tanto nunca el aviso de "en proceso"/"despachado"/pago. La única
excepción es la etapa marcada `send_dispatch_terms` (hoy "Confirmado" en el
pipeline "Ventas" de Jose): entrar a esa etapa, desde el Kanban o desde
`confirm_order`, dispara una vez el aviso de política de envío.

### 3. Formulario de pedido (`DealForm`, desde Pipelines) — edición manual

Permite editar título, valor, moneda, costo de envío, contacto, pipeline,
etapa, asignado, notas, fecha esperada, e ítems del pedido. **No** permite
editar `in_process_at`/`dispatched_at` directamente — esos solo se tocan
desde Acciones. Sí tiene dos botones aparte que sí cambian `status`:

- **Marcar ganado / Marcar perdido / Reabrir** (`handleStatusChange`) — el
  único otro camino humano (fuera de aprobar un pago) para poner
  `status='won'` o `status='lost'`. Desde el 2026-11-30 esto también avisa
  al cliente por WhatsApp (antes era silencioso — ver `docs/ORDER_FLOW.md`,
  hallazgo 5).

## Cancelaciones y devoluciones

- **Cancelar** (`cancel_order`, por el cliente vía IA, solo si no se ha
  despachado) libera automáticamente el stock reservado de ese pedido.
- **Devolución** (`request_return` por el cliente, revisión humana en
  Acciones) es un flujo aparte del pedido original — no lo cancela ni
  revierte su `status`, solo mueve stock del ítem devuelto si se aprueba.

## Qué falta (honesto, no implementado)

- No hay vencimiento automático de reserva de stock para un pedido
  confirmado y nunca pagado.
- No hay un registro de auditoría centralizado de quién cambió qué estado
  y cuándo más allá de los timestamps propios de cada campo
  (`reviewed_by`/`reviewed_at` en pagos y devoluciones sí existen;
  `handleStatusChange` del formulario no registra quién lo hizo).
- Calendar / agendamiento de entregas o citas con Google Calendar real: pedido
  por Jose (2026-11-30), todavía sin alcance detallado ni construido — ver
  nota en el artifact del plan de trabajo.
