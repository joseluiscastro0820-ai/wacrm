"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { CURRENCIES, formatCurrency } from "@/lib/currency";
import type {
  Contact,
  Conversation,
  Deal,
  DealItem,
  DealStatus,
  DeliveryZone,
  PipelineStage,
  Product,
  Profile,
  VolumeDiscount,
} from "@/types";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Check,
  X,
  Trash2,
  MessageSquare,
  DollarSign,
  Loader2,
  Plus,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { maybeSendDispatchTerms } from "@/lib/deals/dispatch-terms";

/**
 * A deal_items row being edited in this form. `key` is a client-only
 * stable id for the React list (new rows have no `id` yet); `id` is
 * set only for a row that already exists in the DB, so save() knows
 * whether it's inserting fresh or just re-sending the full set.
 */
interface WorkingItem {
  key: string;
  id?: string;
  product_id: string;
  product_name: string;
  unit_price: number;
  currency: string;
  quantity: number;
  /**
   * Set when addItem() applied a volume_discounts rule (migration 043)
   * to this line's unit_price — display only, so the agent can see why
   * the price is lower than the product's list price. The discount is
   * already baked into unit_price; this is never sent to the DB.
   */
  discountPercent?: number;
}

interface DealFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deal?: Deal | null;
  pipelineId: string;
  stages: PipelineStage[];
  defaultStageId?: string;
  onSaved: () => void;
}

export function DealForm({
  open,
  onOpenChange,
  deal,
  pipelineId,
  stages,
  defaultStageId,
  onSaved,
}: DealFormProps) {
  const t = useTranslations("Pipelines.form");
  const supabase = createClient();
  const { accountId, defaultCurrency, defaultDeliveryFee } = useAuth();

  const [title, setTitle] = useState("");
  const [value, setValue] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency);
  const [deliveryFee, setDeliveryFee] = useState("");
  const [contactId, setContactId] = useState("");
  const [stageId, setStageId] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [expectedCloseDate, setExpectedCloseDate] = useState("");
  const [notes, setNotes] = useState("");

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [volumeDiscounts, setVolumeDiscounts] = useState<VolumeDiscount[]>([]);
  const [items, setItems] = useState<WorkingItem[]>([]);
  const [newItemProductId, setNewItemProductId] = useState("");
  const [newItemQuantity, setNewItemQuantity] = useState("1");
  const [linkedConversation, setLinkedConversation] =
    useState<Conversation | null>(null);

  const [saving, setSaving] = useState(false);
  const [statusAction, setStatusAction] = useState<DealStatus | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Reset the form fields every time the sheet opens or its input
  // props change. This is a legitimate prop-driven sync; the rule is
  // over-cautious here, hence the block-level disable.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setNewItemProductId("");
    setNewItemQuantity("1");
    if (deal) {
      setTitle(deal.title);
      setValue(String(deal.value ?? ""));
      setCurrency(deal.currency || defaultCurrency);
      // Fall back to the account's configured default (Settings) when
      // this deal has no delivery fee of its own yet — same "pedido
      // never explicitly set it" case as a brand-new deal, below.
      setDeliveryFee(
        deal.delivery_fee === null || deal.delivery_fee === undefined
          ? defaultDeliveryFee === null
            ? ""
            : String(defaultDeliveryFee)
          : String(deal.delivery_fee),
      );
      // contact_id is nullable when the contact has been deleted
      // (migration 004: ON DELETE SET NULL). "" means "no selection".
      setContactId(deal.contact_id ?? "");
      setStageId(deal.stage_id);
      setAssignedTo(deal.assigned_to ?? "");
      setExpectedCloseDate(deal.expected_close_date ?? "");
      setNotes(deal.notes ?? "");
      setItems([]);
    } else {
      setTitle("");
      setValue("");
      setCurrency(defaultCurrency);
      setDeliveryFee(defaultDeliveryFee === null ? "" : String(defaultDeliveryFee));
      setContactId("");
      setStageId(defaultStageId || stages[0]?.id || "");
      setAssignedTo("");
      setExpectedCloseDate("");
      setNotes("");
      setItems([]);
    }
  }, [open, deal, defaultStageId, stages, defaultCurrency, defaultDeliveryFee]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Load supporting data once the sheet is open
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      const [c, p, pr, dz, vd] = await Promise.all([
        supabase.from("contacts").select("*").order("name"),
        supabase.from("profiles").select("*").order("full_name"),
        supabase
          .from("products")
          .select("*")
          .eq("is_active", true)
          .order("name"),
        supabase.from("delivery_zones").select("*").order("label"),
        supabase.from("volume_discounts").select("*").order("min_quantity"),
      ]);
      if (cancelled) return;
      setContacts((c.data ?? []) as Contact[]);
      setProfiles((p.data ?? []) as Profile[]);
      setProducts((pr.data ?? []) as Product[]);
      setZones((dz.data ?? []) as DeliveryZone[]);
      setVolumeDiscounts((vd.data ?? []) as VolumeDiscount[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, supabase]);

  // Existing items for the deal being edited — loaded separately since
  // it depends on deal.id, not just the sheet being open (a brand-new
  // deal has no items yet; `items` was already cleared above).
  useEffect(() => {
    if (!open || !deal) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("deal_items")
        .select("*")
        .eq("deal_id", deal.id)
        .order("created_at");
      if (cancelled) return;
      const rows = (data ?? []) as DealItem[];
      setItems(
        rows.map((row) => ({
          key: row.id,
          id: row.id,
          product_id: row.product_id ?? "",
          product_name: row.product_name,
          unit_price: row.unit_price,
          currency: row.currency,
          quantity: row.quantity,
        })),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [open, deal, supabase]);

  // Items drive the deal's value once any exist — manual entry stays
  // available only for a freeform deal with no product lines, so a
  // pedido's total always matches what's actually in the catálogo.
  useEffect(() => {
    if (items.length === 0) return;
    const total = items.reduce((sum, it) => sum + it.unit_price * it.quantity, 0);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValue(String(total));
  }, [items]);

  function addItem() {
    const product = products.find((p) => p.id === newItemProductId);
    if (!product) return;
    const quantity = Math.max(1, Math.trunc(Number(newItemQuantity) || 1));

    // Best-matching volume_discounts rule (migration 043) — the
    // highest min_quantity this line's quantity clears. volumeDiscounts
    // is loaded sorted by min_quantity ascending, so the last match
    // found by iterating is the best one.
    const rule = volumeDiscounts.reduce<VolumeDiscount | null>(
      (best, d) => (quantity >= d.min_quantity ? d : best),
      null,
    );
    const unitPrice = rule
      ? Math.round(product.price * (1 - rule.discount_percent / 100) * 100) / 100
      : product.price;

    setItems((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        product_id: product.id,
        product_name: product.name,
        unit_price: unitPrice,
        currency: product.currency,
        quantity,
        discountPercent: rule?.discount_percent,
      },
    ]);
    setNewItemProductId("");
    setNewItemQuantity("1");
  }

  function removeItem(key: string) {
    setItems((prev) => prev.filter((it) => it.key !== key));
  }

  // Fetch linked conversation for the selected contact (newest open one).
  // Clearing on no-selection is sync with prop state; the populated
  // case runs setLinkedConversation inside the async fetch callback.
  useEffect(() => {
    if (!open || !contactId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLinkedConversation(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("conversations")
        .select("*")
        .eq("contact_id", contactId)
        .order("last_message_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (cancelled) return;
      setLinkedConversation((data as Conversation | null) ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, contactId, supabase]);

  async function handleSave() {
    if (!title.trim() || !contactId || !stageId) {
      toast.error(t("toastRequired"));
      return;
    }
    setSaving(true);

    const payload = {
      title: title.trim(),
      value: parseFloat(value) || 0,
      currency,
      delivery_fee: deliveryFee.trim() === "" ? null : parseFloat(deliveryFee) || 0,
      contact_id: contactId,
      pipeline_id: pipelineId,
      stage_id: stageId,
      assigned_to: assignedTo || null,
      notes: notes.trim() || null,
      expected_close_date: expectedCloseDate || null,
    };

    let dealId = deal?.id;

    if (deal) {
      const { error } = await supabase
        .from("deals")
        .update(payload)
        .eq("id", deal.id);
      if (error) {
        toast.error(t("toastFailedSave"));
        setSaving(false);
        return;
      }
    } else {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        toast.error(t("toastNotSignedIn"));
        setSaving(false);
        return;
      }
      if (!accountId) {
        toast.error(t("toastNotLinked"));
        setSaving(false);
        return;
      }
      const { data: inserted, error } = await supabase
        .from("deals")
        .insert({ ...payload, user_id: user.id, account_id: accountId, status: "open" })
        .select("id")
        .single();
      if (error || !inserted) {
        toast.error(t("toastFailedCreate"));
        setSaving(false);
        return;
      }
      dealId = inserted.id;
    }

    // Replace the full item set rather than diffing — simpler and
    // correct either way: the stock triggers net out to zero for any
    // item whose quantity/product didn't actually change.
    if (dealId) {
      await supabase.from("deal_items").delete().eq("deal_id", dealId);
      if (items.length > 0) {
        const { error: itemsError } = await supabase.from("deal_items").insert(
          items.map((it) => ({
            deal_id: dealId,
            product_id: it.product_id || null,
            product_name: it.product_name,
            unit_price: it.unit_price,
            currency: it.currency,
            quantity: it.quantity,
          })),
        );
        if (itemsError) {
          toast.error(t("toastFailedItems"));
        }
      }
    }

    setSaving(false);
    toast.success(deal ? t("toastUpdated") : t("toastCreated"));
    // Fire-and-forget: a WhatsApp hiccup here must never block the
    // save the agent is already waiting on, and it's a no-op unless
    // `stageId` is flagged (and only once per deal — see the helper).
    if (dealId) void maybeSendDispatchTerms(supabase, dealId, stageId);
    onOpenChange(false);
    onSaved();
  }

  async function handleStatusChange(status: DealStatus) {
    if (!deal) return;
    setStatusAction(status);
    const { error } = await supabase
      .from("deals")
      .update({ status })
      .eq("id", deal.id);
    setStatusAction(null);
    if (error) {
      toast.error(t("toastFailedStatus"));
      return;
    }
    toast.success(
      status === "won" ? t("toastMarkedWon") : status === "lost" ? t("toastMarkedLost") : t("toastReopened"),
    );
    if (status === "won") {
      // Fire-and-forget native push to any registered Android device
      // (Fase 2) — never blocks this flow or surfaces its own errors,
      // same contract as the rest of the push/alert pipeline.
      fetch("/api/push/notify-deal-won", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dealId: deal.id }),
      }).catch(() => {});
    }
    // Real gap closed (2026-11-30, Fase 5): marking a deal won/lost
    // from this form is the one status-changing action in the app
    // that never told the customer — every other one (reviewPayment,
    // markInProcess, markDispatched, reviewReturn) already does via
    // this same fire-and-forget /api/whatsapp/send pattern. "open"
    // (reopening) stays silent, same as before.
    if ((status === "won" || status === "lost") && (deal.conversation_id || deal.contact_id)) {
      const code = deal.order_code ? ` ${deal.order_code}` : "";
      const text =
        status === "won"
          ? `✅ Confirmamos tu pago${code}. ¡Gracias! Ya estamos preparando tu pedido.`
          : `⚠️ Tu pedido${code} fue cancelado. Si tienes dudas, escríbenos y lo revisamos juntos.`;
      fetch("/api/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(deal.conversation_id
            ? { conversation_id: deal.conversation_id }
            : { contact_id: deal.contact_id }),
          message_type: "text",
          content_text: text,
        }),
      }).catch(() => {});
    }
    onOpenChange(false);
    onSaved();
  }

  async function handleDelete() {
    if (!deal) return;
    setDeleting(true);
    const { error } = await supabase.from("deals").delete().eq("id", deal.id);
    setDeleting(false);
    if (error) {
      toast.error(t("toastFailedDelete"));
      return;
    }
    toast.success(t("toastDeleted"));
    setConfirmDelete(false);
    onOpenChange(false);
    onSaved();
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="bg-popover border-border text-popover-foreground sm:max-w-lg w-full p-0"
      >
        <div className="flex h-full flex-col">
          <SheetHeader className="border-b border-border/50 p-4">
            <SheetTitle className="text-popover-foreground">
              {deal ? t("editDeal") : t("newDeal")}
            </SheetTitle>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="grid gap-2">
              <Label className="text-muted-foreground">{t("title")}</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("titlePlaceholder")}
                className="border-border bg-muted text-foreground"
              />
            </div>

            <div className="grid gap-2">
              <Label className="text-muted-foreground">{t("contact")}</Label>
              <select
                value={contactId}
                onChange={(e) => setContactId(e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-muted px-2.5 text-sm text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              >
                <option value="">{t("selectContact")}</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name || c.phone}
                  </option>
                ))}
              </select>

              {linkedConversation && (
                <Link
                  href="/inbox"
                  className="mt-1 inline-flex items-center gap-1.5 self-start rounded-md bg-primary/10 px-2 py-1 text-xs text-primary hover:bg-primary/20"
                >
                  <MessageSquare className="h-3 w-3" />
                  {t("linkToConversation")}
                </Link>
              )}
            </div>

            <div className="grid gap-2 rounded-lg border border-border bg-muted/50 p-3">
              <div className="flex items-center justify-between">
                <Label className="text-muted-foreground">{t("itemsLabel")}</Label>
                {items.length > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {formatCurrency(
                      items.reduce((sum, it) => sum + it.unit_price * it.quantity, 0),
                      currency,
                    )}
                  </span>
                )}
              </div>

              {items.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("itemsEmpty")}</p>
              ) : (
                <ul className="space-y-1.5">
                  {items.map((it) => {
                    const product = products.find((p) => p.id === it.product_id);
                    const overStock =
                      product?.track_stock && it.quantity > product.stock_quantity;
                    return (
                      <li
                        key={it.key}
                        className="flex items-center gap-2 rounded-md bg-background/60 px-2 py-1.5 text-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-foreground">
                            {it.quantity}× {it.product_name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatCurrency(it.unit_price * it.quantity, it.currency)}
                            {it.discountPercent != null && (
                              <span className="ml-1.5 text-emerald-400">
                                {t("itemsVolumeDiscount", { percent: it.discountPercent })}
                              </span>
                            )}
                            {overStock && (
                              <span className="ml-1.5 text-amber-400">
                                {t("itemsOverStock", { count: product!.stock_quantity })}
                              </span>
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(it.key)}
                          aria-label={t("itemsRemove")}
                          className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="flex gap-2">
                <select
                  value={newItemProductId}
                  onChange={(e) => setNewItemProductId(e.target.value)}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-muted px-2.5 text-sm text-foreground outline-none focus:border-primary"
                >
                  <option value="">{t("itemsSelectProduct")}</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatCurrency(p.price, p.currency)}
                    </option>
                  ))}
                </select>
                <Input
                  type="number"
                  min="1"
                  step="1"
                  value={newItemQuantity}
                  onChange={(e) => setNewItemQuantity(e.target.value)}
                  className="w-16 border-border bg-muted text-foreground"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={!newItemProductId}
                  onClick={addItem}
                  className="shrink-0 border-border bg-transparent text-foreground hover:bg-muted"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-[1fr_110px] gap-3">
              <div className="grid gap-2">
                <Label className="text-muted-foreground">{t("value")}</Label>
                <div className="relative">
                  <DollarSign className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="number"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder="0"
                    readOnly={items.length > 0}
                    title={items.length > 0 ? t("itemsValueFromItems") : undefined}
                    className="border-border bg-muted pl-7 text-foreground disabled:opacity-100"
                  />
                </div>
                {items.length > 0 && (
                  <p className="text-xs text-muted-foreground">{t("itemsValueFromItems")}</p>
                )}
              </div>
              <div className="grid gap-2">
                <Label className="text-muted-foreground">{t("currency")}</Label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border bg-muted px-2.5 text-sm text-foreground outline-none focus:border-primary"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-2">
              <Label className="text-muted-foreground">{t("deliveryFee")}</Label>
              <div className="relative">
                <Truck className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="number"
                  value={deliveryFee}
                  onChange={(e) => setDeliveryFee(e.target.value)}
                  placeholder={t("deliveryFeePlaceholder")}
                  className="border-border bg-muted pl-7 text-foreground"
                />
              </div>
              {zones.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {zones.map((z) => (
                    <button
                      key={z.id}
                      type="button"
                      onClick={() => setDeliveryFee(String(z.fee))}
                      className="rounded-full border border-border bg-muted/50 px-2.5 py-1 text-xs text-muted-foreground hover:border-primary hover:text-primary"
                    >
                      {z.label} · {z.fee}
                    </button>
                  ))}
                </div>
              )}
              {deal?.dispatch_terms_sent_at && (
                <p className="text-xs text-muted-foreground">
                  {t("dispatchTermsSent")}
                </p>
              )}
            </div>

            <div className="grid gap-2">
              <Label className="text-muted-foreground">{t("expectedCloseDate")}</Label>
              <Input
                type="date"
                value={expectedCloseDate}
                onChange={(e) => setExpectedCloseDate(e.target.value)}
                className="border-border bg-muted text-foreground"
              />
            </div>

            <div className="grid gap-2">
              <Label className="text-muted-foreground">{t("stage")}</Label>
              <select
                value={stageId}
                onChange={(e) => setStageId(e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-muted px-2.5 text-sm text-foreground outline-none focus:border-primary"
              >
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-2">
              <Label className="text-muted-foreground">{t("assignedTo")}</Label>
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-muted px-2.5 text-sm text-foreground outline-none focus:border-primary"
              >
                <option value="">{t("unassigned")}</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name || p.email}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-2">
              <Label className="text-muted-foreground">{t("notes")}</Label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t("notesPlaceholder")}
                className="min-h-[100px] border-border bg-muted text-foreground"
              />
            </div>

            {deal && (
              <div className="space-y-2 rounded-lg border border-border bg-muted/50 p-3">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {t("status")}
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    onClick={() => handleStatusChange("won")}
                    disabled={!!statusAction || deal.status === "won"}
                    className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                  >
                    {statusAction === "won" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <>
                        <Check className="mr-1 h-4 w-4" />
                        {t("markAsWon")}
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => handleStatusChange("lost")}
                    disabled={!!statusAction || deal.status === "lost"}
                    className="flex-1 bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    {statusAction === "lost" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <>
                        <X className="mr-1 h-4 w-4" />
                        {t("markAsLost")}
                      </>
                    )}
                  </Button>
                </div>
                {deal.status && deal.status !== "open" && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => handleStatusChange("open")}
                    disabled={!!statusAction}
                    className="w-full text-muted-foreground hover:text-foreground"
                  >
                    {t("reopenDeal")}
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="border-t border-border/50 bg-popover/80 p-4">
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="flex-1 border-border bg-transparent text-muted-foreground hover:bg-muted"
              >
                {t("cancel")}
              </Button>
              <Button
                onClick={handleSave}
                disabled={saving || !title.trim() || !contactId || !stageId}
                className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {saving ? t("saving") : deal ? t("saveChanges") : t("createDeal")}
              </Button>
            </div>

            {deal &&
              (confirmDelete ? (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs">
                  <span className="text-red-300">{t("deletePrompt")}</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      disabled={deleting}
                      className="rounded px-2 py-1 text-muted-foreground hover:bg-muted"
                    >
                      {t("cancel")}
                    </button>
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={deleting}
                      className="rounded bg-red-600 px-2 py-1 font-medium text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {deleting ? t("deleting") : t("confirm")}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="mt-3 flex w-full items-center justify-center gap-1 text-xs text-red-400 hover:text-red-300"
                >
                  <Trash2 className="h-3 w-3" />
                  {t("deleteDeal")}
                </button>
              ))}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
