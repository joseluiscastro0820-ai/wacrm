/**
 * Incoming WhatsApp calls (Calling API, `calls` webhook field). The CRM has
 * no voice stack, so a ringing call is declined right away and the caller
 * gets a short written notice. Pure helpers live here so they can be tested.
 */

export const CALL_NOTICE_TEXT =
  'Hola, por este número no atendemos llamadas. Escríbenos por aquí y con gusto te ayudamos.'

/** Don't repeat the notice if the same person calls again within this window. */
export const CALL_NOTICE_COOLDOWN_MIN = 10

export interface MetaCall {
  id: string
  from?: string
  to?: string
  event?: string
  direction?: string
}

export interface CallContact {
  profile?: { name?: string }
  wa_id?: string
}

/** A user-initiated call that is ringing and waiting for the business. */
export function isIncomingCallRing(call: MetaCall): boolean {
  return (
    !!call.id &&
    call.event === 'connect' &&
    call.direction !== 'BUSINESS_INITIATED'
  )
}

/**
 * The caller's phone, digits only. Meta may omit it when the user has a
 * username; then there is nobody to write to and this returns null.
 */
export function callerPhone(
  call: MetaCall,
  contacts?: CallContact[],
): string | null {
  const raw = contacts?.[0]?.wa_id || call.from || ''
  const digits = raw.replace(/\D/g, '')
  return digits.length >= 7 ? digits : null
}

/** False when a notice already went out within the cooldown (events are pre-filtered by time). */
export function shouldSendNotice(
  recentCallEvents: { payload?: { notice_sent?: boolean } | null }[],
): boolean {
  return !recentCallEvents.some((e) => e.payload?.notice_sent === true)
}
