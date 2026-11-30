# PAYMENTS — Agent Bot

Cómo funciona el ciclo de pago de un pedido de Agent Bot, y por qué está
construido así. Complementa `docs/SALES_FLOW.md`.

## La regla no negociable

**La IA nunca confirma un pago.** Solo un humano, aprobando un comprobante
desde Acciones → "Pagos por revisar", puede marcar un pedido como pagado
(`deals.status = 'won'`). Esto no es solo una instrucción al modelo — está
implementado como un bloqueo real en el código: ningún tool de IA en
`src/lib/ai/tools.ts` ni `src/lib/deals/conversation-cart.ts` escribe
`deals.status`. El único otro camino que lo hace es el botón manual
"Marcar ganado/perdido" del formulario de pedido — también humano, nunca la
IA.

## El ciclo completo

1. **Instrucciones de pago** (`send_payment_instructions`): la IA repite
   **textual** lo que el negocio configuró en Ajustes
   (`accounts.payment_instructions`) junto con el total real del pedido.
   Nunca inventa número de cuenta, banco ni nada — si no está configurado,
   delega a un humano en vez de adivinar.
2. **Comprobante** (`submit_payment_proof`): cuando el cliente dice "ya
   pagué" (o envía una imagen), se crea una fila `pending` en
   `payment_proofs` (migración `052_payments.sql`), adjuntando
   automáticamente la última imagen que el cliente envió en el chat.
   - Protección anti-duplicado: si ya hay un comprobante `pending` para el
     mismo pedido, no se crea uno nuevo.
3. **Revisión humana** (Acciones → "Pagos por revisar"): muestra la foto del
   comprobante, la nota del cliente y dos botones.
   - **Aprobar** → `payment_proofs.status='approved'` + `deals.status='won'`.
     Esto es lo único que hace que el pedido aparezca en "Pedidos por
     despachar". Avisa al cliente por WhatsApp que su pago quedó confirmado.
   - **Rechazar** → `payment_proofs.status='rejected'`, el `deal` queda
     igual (no se pierde el pedido). Avisa al cliente pidiendo reenviar un
     comprobante correcto.

## Qué pasa si el comprobante está mal o es ambiguo

El agente que revisa decide — no hay heurística automática de "comprobante
válido". Rechazar es reversible: el cliente puede volver a enviar uno nuevo
y vuelve a aparecer en la cola de revisión.

## Verificación hecha (ver `docs/TESTING.md`, sección Pagos)

- Prueba en vivo real: insertar y aprobar un comprobante de prueba, confirmar
  que el pedido cae en "Pedidos por despachar".
- Confirmado por código (no por inspección manual) que ninguna de las 10
  tools de pedidos/pagos de la IA escribe `deals.status` jamás.
- Un segundo "ya pagué" para el mismo pedido no duplica el comprobante
  pendiente.
- Roles mínimos reales verificados en las políticas RLS: agente para
  aprobar pagos, admin para editar instrucciones de pago.

## Qué falta (honesto, no implementado)

- No hay vencimiento automático de un pedido confirmado y nunca pagado — el
  stock queda reservado indefinidamente hasta que un humano lo cancele o
  apruebe el pago (ver `docs/ORDER_MANAGEMENT.md`).
- No hay forma de registrar un pago parcial — es todo o nada por comprobante.
