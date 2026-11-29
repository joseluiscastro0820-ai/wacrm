import type { SupabaseClient } from '@supabase/supabase-js'
import { sendAdminAlert } from '@/lib/whatsapp/send-admin-alert'
import { sendAccountPush } from '@/lib/push/send-push'

/**
 * Files a new pending payment-proof claim when the customer says "ya
 * pagué" (the AI's `submit_payment_proof` tool, src/lib/ai/tools.ts).
 * Mirrors src/lib/returns/create-pending-return.ts exactly, same
 * reasoning: this only FILES the claim for a human to review from
 * Acciones — it never marks anything paid or moves `deals.status`
 * itself. That's Jose's one non-negotiable rule for Fase 4: the AI
 * can relay payment instructions and record that a customer claims to
 * have paid, but only a human, after checking the bank, approves it.
 *
 * Attaches the most recent inbound image in this conversation as the
 * proof photo, if there is one — the tool never asks the model for a
 * media URL (it wouldn't reliably have one), it just looks at what the
 * customer actually sent.
 *
 * Never throws: both admin-notification calls are best-effort: the
 * insert's own failure is left for the caller (the tool handler) to
 * turn into a string result.
 */
export async function createPendingPaymentProof(
  db: SupabaseClient,
  args: {
    accountId: string
    conversationId: string
    contactId: string
    dealId: string
    orderCode: string
    customerNote?: string | null
  },
): Promise<{ error: string | null }> {
  const { accountId, conversationId, contactId, dealId, orderCode, customerNote } = args

  const { data: lastImage } = await db
    .from('messages')
    .select('media_url')
    .eq('conversation_id', conversationId)
    .eq('sender_type', 'customer')
    .eq('media_type', 'image')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const { error } = await db.from('payment_proofs').insert({
    account_id: accountId,
    conversation_id: conversationId,
    contact_id: contactId,
    deal_id: dealId,
    proof_image_url: lastImage?.media_url ?? null,
    customer_note: customerNote || null,
    status: 'pending',
  })
  if (error) return { error: error.message }

  void sendAdminAlert(
    accountId,
    `Nuevo pago por confirmar: pedido ${orderCode}.`,
  )
  void sendAccountPush(accountId, {
    title: 'Pago por confirmar',
    body: `Pedido ${orderCode}`,
    path: '/actions',
  })

  return { error: null }
}
