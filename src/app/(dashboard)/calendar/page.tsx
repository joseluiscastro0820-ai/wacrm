"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useDateFnsLocale } from "@/i18n/date-locale";
import { format, isToday, isPast } from "date-fns";
import {
  CalendarClock,
  Loader2,
  Phone,
  Package,
  AlertTriangle,
} from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import type { DealStatus } from "@/types";

// Agenda screen for Fase 6's two Calendar triggers (see
// src/lib/deals/conversation-cart.ts): a customer-requested delivery
// date (`requested_delivery_at`) and the after-hours confirmation
// reminder (`calendar_reminder_at`, migration 056). Both are plain
// columns on `deals` now, independent of whether the account has
// Google Calendar connected, so this screen works even for accounts
// that never connected Google — it's the in-app equivalent Jose asked
// for ("ver los pedidos agendados... solo en el celular?").
//
// Deliberately an agenda (date-grouped list), not a month grid: Jose
// uses wacrm mostly from his phone, and a 7-column grid is cramped at
// phone width, whereas a vertical list of day headers scrolls
// naturally (same reasoning the sidebar's mobile drawer already
// follows elsewhere in this codebase).

type AgendaType = "delivery" | "reminder";

interface AgendaRow {
  id: string;
  title: string;
  value: number;
  currency?: string;
  status?: DealStatus;
  order_code?: string | null;
  requested_delivery_at?: string | null;
  calendar_reminder_at?: string | null;
  contact?: { name: string | null; phone: string | null } | null;
}

interface AgendaItem extends AgendaRow {
  agendaDate: string;
  agendaType: AgendaType;
}

export default function CalendarPage() {
  const t = useTranslations("Calendar.page");
  const supabase = createClient();
  const { accountId } = useAuth();
  const dateLocale = useDateFnsLocale();

  const [items, setItems] = useState<AgendaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPast, setShowPast] = useState(false);

  const fetchAgenda = useCallback(async () => {
    if (!accountId) return;
    setLoading(true);

    const { data, error } = await supabase
      .from("deals")
      .select(
        "id, title, value, currency, status, order_code, requested_delivery_at, calendar_reminder_at, contact:contacts(name, phone)",
      )
      .eq("account_id", accountId)
      .neq("status", "lost")
      .or("requested_delivery_at.not.is.null,calendar_reminder_at.not.is.null");

    if (error) {
      toast.error(t("toastFailedLoad"));
      setLoading(false);
      return;
    }

    const rows = (data ?? []) as unknown as AgendaRow[];
    const flattened: AgendaItem[] = [];
    for (const row of rows) {
      if (row.requested_delivery_at) {
        flattened.push({ ...row, agendaDate: row.requested_delivery_at, agendaType: "delivery" });
      }
      if (row.calendar_reminder_at) {
        flattened.push({ ...row, agendaDate: row.calendar_reminder_at, agendaType: "reminder" });
      }
    }
    flattened.sort((a, b) => new Date(a.agendaDate).getTime() - new Date(b.agendaDate).getTime());

    setItems(flattened);
    setLoading(false);
  }, [supabase, accountId, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchAgenda();
  }, [fetchAgenda]);

  const visible = items.filter(
    (item) => showPast || isToday(new Date(item.agendaDate)) || !isPast(new Date(item.agendaDate)),
  );

  const groups: { key: string; date: Date; items: AgendaItem[] }[] = [];
  for (const item of visible) {
    const date = new Date(item.agendaDate);
    const key = format(date, "yyyy-MM-dd");
    let group = groups.find((g) => g.key === key);
    if (!group) {
      group = { key, date, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t("title")}</h1>
          <p className="text-sm text-muted-foreground mt-1">{t("subtitle")}</p>
        </div>
        <button
          type="button"
          onClick={() => setShowPast((v) => !v)}
          className="self-start text-xs text-muted-foreground underline hover:text-foreground sm:self-auto"
        >
          {showPast ? t("hidePast") : t("showPast")}
        </button>
      </div>

      {loading ? (
        <div className="flex flex-col items-center gap-2 py-16">
          <Loader2 className="size-6 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">{t("loading")}</p>
        </div>
      ) : groups.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-16 text-center">
          <CalendarClock className="size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => {
            const overdue = isPast(group.date) && !isToday(group.date);
            const today = isToday(group.date);
            return (
              <div key={group.key}>
                <h2
                  className={`mb-2 flex items-center gap-1.5 text-sm font-semibold capitalize ${
                    overdue ? "text-red-400" : today ? "text-primary" : "text-foreground"
                  }`}
                >
                  {overdue && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
                  {format(group.date, "EEEE d 'de' MMMM", { locale: dateLocale })}
                  {today && (
                    <span className="text-[10px] font-medium text-primary">· {t("todayBadge")}</span>
                  )}
                </h2>
                <div className="space-y-2">
                  {group.items.map((item, idx) => (
                    <div
                      key={`${item.id}-${item.agendaType}-${idx}`}
                      className="flex items-start justify-between gap-3 rounded-xl border border-border/50 bg-muted/70 px-4 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              item.agendaType === "delivery"
                                ? "bg-sky-500/15 text-sky-400"
                                : "bg-amber-500/15 text-amber-400"
                            }`}
                          >
                            {item.agendaType === "delivery" ? (
                              <Package className="h-3 w-3" />
                            ) : (
                              <AlertTriangle className="h-3 w-3" />
                            )}
                            {item.agendaType === "delivery" ? t("typeDelivery") : t("typeReminder")}
                          </span>
                          {item.order_code && (
                            <span className="font-mono text-xs text-muted-foreground">
                              {item.order_code}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 truncate text-sm font-medium text-foreground">
                          {item.title}
                        </p>
                        <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                          <Phone className="h-3 w-3 shrink-0" />
                          <span className="truncate">
                            {item.contact?.name || item.contact?.phone || t("noContact")}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-bold text-primary">
                          {formatCurrency(item.value, item.currency)}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {format(new Date(item.agendaDate), "HH:mm")}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
