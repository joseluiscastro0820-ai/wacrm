import type { SupabaseClient } from "@supabase/supabase-js";
import { sendMessageToConversation } from "@/lib/whatsapp/send-message";

// Hardcoded Spanish, same reasoning as the return-confirmation text in
// the WhatsApp webhook route: this speaks to the CUSTOMER, not the
// app UI (which goes through next-intl), and there's no per-account
// customer locale anywhere in this codebase to key off of yet.
const DISPATCH_TERMS_TEXT =
  "📦 Tu pedido fue confirmado. Te contamos nuestra política de envíos: una vez el pedido salga despachado, si decides cancelarlo, el costo del domicilio corre por tu cuenta. ¡Gracias por tu compra!";

/** Shared eligibility check for both send paths below: same deal,
 *  same stage flag, same one-time-only guard either way. Returns
 *  `null` when nothing should be sent. */
async function checkDispatchTermsEligible(
  supabase: SupabaseClient,
  dealId: string,
  newStageId: string,
): Promise<{ contactId: string } | null> {
  const [{ data: deal }, { data: stage }] = await Promise.all([
    supabase
      .from("deals")
      .select("id, contact_id, dispatch_terms_sent_at")
      .eq("id", dealId)
      .maybeSingle(),
    supabase
      .from("pipeline_stages")
      .select("send_dispatch_terms")
      .eq("id", newStageId)
      .maybeSingle(),
  ]);

  if (!deal || !stage) return null;
  if (!stage.send_dispatch_terms) return null;
  if (deal.dispatch_terms_sent_at) return null; // already sent once for this deal
  if (!deal.contact_id) return null; // no contact — nowhere to send it
  return { contactId: deal.contact_id };
}

/**
 * Fires once per deal — the moment it's moved INTO a pipeline stage
 * flagged `send_dispatch_terms` (today, "Confirmado" on Jose's
 * "Ventas" pipeline) — sending the customer a WhatsApp note on the
 * delivery-cancellation policy: cancelling after the pedido is
 * despachado means the domicilio cost is on them (same policy
 * Rappi/Domicilios.com-style platforms disclose up front).
 *
 * Called from both places a deal's stage_id can change — the kanban
 * board's drag-and-drop (PipelinesPage.handleDealMoved) and the deal
 * form's save (DealForm.handleSave) — so it fires regardless of which
 * UI moved the card. Idempotent via `deals.dispatch_terms_sent_at`:
 * a deal that re-enters the flagged stage, or was saved twice, is
 * never messaged a second time.
 *
 * Best-effort and silent on any failure (missing stage flag, no
 * contact, send API error) — a WhatsApp hiccup must never block or
 * roll back the stage move itself, which already succeeded by the
 * time this is called.
 */
export async function maybeSendDispatchTerms(
  supabase: SupabaseClient,
  dealId: string,
  newStageId: string,
): Promise<void> {
  try {
    const eligible = await checkDispatchTermsEligible(supabase, dealId, newStageId);
    if (!eligible) return;

    const res = await fetch("/api/whatsapp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contact_id: eligible.contactId,
        message_type: "text",
        content_text: DISPATCH_TERMS_TEXT,
      }),
    });
    if (!res.ok) return;

    await supabase
      .from("deals")
      .update({ dispatch_terms_sent_at: new Date().toISOString() })
      .eq("id", dealId);
  } catch {
    // Best-effort — see function doc.
  }
}

/**
 * Same disclosure, same one-time guard, but for server-side callers
 * that have no logged-in human session and no browser `window.location`
 * to resolve `/api/whatsapp/send` against (the AI's own `confirm_order`
 * tool, see src/lib/deals/conversation-cart.ts — added 2026-11-29 so an
 * AI-created order gets this disclosure too, not only one a human
 * drags into the flagged stage by hand). Sends straight through the
 * shared `sendMessageToConversation` core instead of the authenticated
 * HTTP route, using the conversation the caller is already in rather
 * than re-deriving one from `contact_id`.
 */
export async function maybeSendDispatchTermsServer(
  supabase: SupabaseClient,
  accountId: string,
  dealId: string,
  conversationId: string,
  newStageId: string,
): Promise<void> {
  try {
    const eligible = await checkDispatchTermsEligible(supabase, dealId, newStageId);
    if (!eligible) return;

    await sendMessageToConversation(supabase, accountId, {
      conversationId,
      messageType: "text",
      contentText: DISPATCH_TERMS_TEXT,
    });

    await supabase
      .from("deals")
      .update({ dispatch_terms_sent_at: new Date().toISOString() })
      .eq("id", dealId);
  } catch {
    // Best-effort — see function doc.
  }
}
