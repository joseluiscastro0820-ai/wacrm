"use client";

import { formatDistanceToNow } from "date-fns";
import type { Locale } from "date-fns";
import { MessageSquareText } from "lucide-react";
import type { Conversation } from "@/types";
import type { MessageHit } from "@/hooks/use-message-search";
import { buildSnippet } from "@/lib/inbox/message-search";

export interface MessageHitRow {
  hit: MessageHit;
  conversation: Conversation;
}

/** Messages that match the search box, one row per hit; click opens the chat. */
export function MessageSearchResults({
  rows,
  query,
  title,
  dateLocale,
  onSelect,
}: {
  rows: MessageHitRow[];
  query: string;
  title: string;
  dateLocale: Locale;
  onSelect: (conversation: Conversation, messageId: string) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <div className="border-t border-border p-2">
      <div className="mb-2 flex items-center gap-1.5 px-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        <MessageSquareText className="h-3.5 w-3.5" />
        {title}
      </div>
      <div className="flex flex-col gap-2">
        {rows.map(({ hit, conversation }) => {
          const name =
            conversation.contact?.name || conversation.contact?.phone || "";
          const s = buildSnippet(hit.content_text ?? "", query);
          return (
            <button
              key={hit.id}
              type="button"
              onClick={() => onSelect(conversation, hit.id)}
              className="w-full rounded-xl border border-border/60 bg-muted/20 px-3 py-2 text-left transition-colors hover:border-border hover:bg-muted/50"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-medium text-foreground">
                  {name}
                </span>
                <span className="shrink-0 text-[10px] text-muted-foreground">
                  {formatDistanceToNow(new Date(hit.created_at), {
                    addSuffix: false,
                    locale: dateLocale,
                  })}
                </span>
              </div>
              <p className="mt-0.5 line-clamp-2 break-words text-xs text-muted-foreground">
                {s.before}
                {s.match && (
                  <mark className="rounded bg-primary/20 px-0.5 text-foreground">
                    {s.match}
                  </mark>
                )}
                {s.after}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
