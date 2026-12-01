"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/** How long the live connection must stay down before we warn the agent. */
const REALTIME_DOWN_GRACE_MS = 8000;

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export type ConnectionIssue = "offline" | "reconnecting" | null;

/**
 * What to tell the agent about connectivity:
 * - "offline": the browser reports no network at all (shown immediately).
 * - "reconnecting": network is up but the realtime channel dropped after
 *   having been connected and stayed down for a few seconds, so new
 *   messages may not appear on their own.
 * - null: all good (also during the initial connect, to avoid a flash).
 */
export function useConnectionStatus(realtimeConnected: boolean): ConnectionIssue {
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

  const everConnectedRef = useRef(false);
  const [realtimeDown, setRealtimeDown] = useState(false);

  useEffect(() => {
    if (realtimeConnected) {
      everConnectedRef.current = true;
      return;
    }
    if (!everConnectedRef.current) return;
    const timer = setTimeout(() => setRealtimeDown(true), REALTIME_DOWN_GRACE_MS);
    return () => {
      clearTimeout(timer);
      setRealtimeDown(false);
    };
  }, [realtimeConnected]);

  if (!online) return "offline";
  if (realtimeDown) return "reconnecting";
  return null;
}
