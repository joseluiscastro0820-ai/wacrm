# OWNER_ACTIONS — qué debe hacer Jose manualmente

Lista corta de lo que el sistema NO hace solo — requiere que tú (o quien
atienda) entre y actúe. Versión técnica de referencia; la versión en
lenguaje cotidiano, con el recorrido completo del cliente, está en
`docs/GUIA_CATALOGO_PEDIDOS.md`.

## Todos los días (o cuando llegue una alerta)

1. **Aprobar o rechazar comprobantes de pago** — Acciones → "Pagos por
   revisar". Esta es LA acción que confirma un pedido como pagado; la IA
   nunca lo hace sola, así que si no entras, el pedido se queda esperando
   para siempre.
2. **Marcar "en proceso" y "despachado"** — Acciones → "Pedidos por
   despachar", a medida que preparas y envías cada pedido ya pagado.
3. **Aprobar o rechazar devoluciones** — Acciones → "Devoluciones
   pendientes".
4. **Atender handoffs** — Acciones te muestra las conversaciones donde el
   bot se pausó: por un guardrail (el cliente pidió algo que el bot no debe
   resolver solo) o porque la IA falló de verdad (cuota agotada, error de
   red) — desde el 2026-11-30 esto último también te avisa por WhatsApp/push
   apenas pasa, no solo en el listado de Acciones.

## De vez en cuando (configuración, no operación diaria)

- **Instrucciones de pago** (Ajustes → Deals) — lo que el bot repite
  textual al cliente. Revisar que esté siempre actualizado; si queda vacío,
  el bot delega a un humano en vez de inventar.
- **Número de WhatsApp público del catálogo** (Ajustes) — el que usa el
  botón `wa.me` del catálogo público.
- **Fotos y datos del catálogo** (`/catalog`) — foto, precio, descripción,
  stock, categoría.
- **Zonas de entrega y descuentos por volumen**.

## Cosas que NUNCA tienes que hacer a mano (ya las hace el sistema)

- Avisar al cliente que su pago fue confirmado, que su pedido está en
  proceso o fue despachado, o el resultado de su devolución — todo eso se
  dispara solo apenas haces la acción correspondiente en Acciones.
- Calcular el costo de envío o aplicar el descuento por volumen de un
  pedido — `confirm_order` ya lo hace.
- Asignar el código del pedido (AF-0001, etc.).

## Riesgos a tener presentes (honesto, no resuelto todavía)

- **Mover una tarjeta en el Kanban de Pipelines no reemplaza marcar "en
  proceso"/"despachado"/aprobar un pago en Acciones** — mover la tarjeta
  solo cambia su posición visual, no dispara ningún aviso al cliente ni
  cambia el pago. Para que el cliente se entere de algo, siempre hay que
  usar el botón correspondiente en Acciones (o, para ganado/perdido, el
  formulario de pedido).
- **No hay vencimiento automático** de un pedido confirmado que nunca se
  paga — el stock queda reservado hasta que tú lo canceles o apruebes el
  pago a mano.
- **Fase 6 del plan original** (si existía algo más allá de lo ya cubierto)
  sigue perdida — el documento se creó en un computador que ya no tiene esa
  copia. Pendiente decidir si se reconstruye o se descarta.
- **Calendar / Google Calendar real**: pediste que se agregue (2026-11-30);
  falta definir exactamente qué se agenda (entregas, citas) antes de
  empezar a construirlo — requiere además que configures credenciales
  OAuth de Google por tu cuenta en Google Cloud Console, algo que solo tú
  puedes autorizar.
