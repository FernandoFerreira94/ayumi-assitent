"use client";

import { useEffect, useState } from "react";
import { LOCK_CHANGED, lockPlugin, type LockStatus } from "./lock";

/** Bloqueio deste aparelho; null sem o plugin, até ler ou em erro. */
export function useLockStatus(): LockStatus | null {
  const [status, setStatus] = useState<LockStatus | null>(null);
  useEffect(() => {
    const plugin = lockPlugin();
    if (!plugin) return;
    let alive = true;
    const read = async () => {
      const next = await plugin.status().catch(() => null);
      if (alive && next) setStatus(next);
    };
    void read();
    document.addEventListener("visibilitychange", read);
    window.addEventListener(LOCK_CHANGED, read);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", read);
      window.removeEventListener(LOCK_CHANGED, read);
    };
  }, []);
  return status;
}
