"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  MESSAGE_SEARCH_LIMIT,
  MESSAGE_SEARCH_MIN_CHARS,
  escapeLike,
} from "@/lib/inbox/message-search";

export interface MessageHit {
  id: string;
  conversation_id: string;
  content_text: string;
  created_at: string;
  sender_type: string;
}

/**
 * Debounced search inside message bodies. RLS already limits rows to the
 * caller's account. Results of an outdated query are dropped.
 */
export function useMessageSearch(query: string): {
  hits: MessageHit[];
  searching: boolean;
} {
  const q = query.trim();
  const active = q.length >= MESSAGE_SEARCH_MIN_CHARS;
  const [state, setState] = useState<{ q: string; hits: MessageHit[] }>({
    q: "",
    hits: [],
  });

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("messages")
        .select("id, conversation_id, content_text, created_at, sender_type")
        .ilike("content_text", `%${escapeLike(q)}%`)
        .order("created_at", { ascending: false })
        .limit(MESSAGE_SEARCH_LIMIT);
      if (cancelled) return;
      if (error) {
        console.error("Message search failed:", error.message);
        setState({ q, hits: [] });
        return;
      }
      setState({ q, hits: (data ?? []) as MessageHit[] });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, active]);

  return {
    hits: active && state.q === q ? state.hits : [],
    searching: active && state.q !== q,
  };
}
