// src/components/nav/Shortcuts.tsx
"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import { openSearch } from "@/features/search/open";
import { isDateStr, todayStr } from "@/lib/dates";
import { shiftDay, shortcutFor } from "@/lib/shortcuts";
import { openShortcutsHelp } from "./ShortcutsDialog";

/** Atalhos das pranchas: N novo agendamento, / busca da tela, Ctrl+K busca do app, ← → dia anterior/seguinte e T hoje no Painel, ? lista. */
export function Shortcuts() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const hasLayer = !!document.querySelector("dialog[open], [data-vaul-drawer][data-state='open']");
      // Ctrl+K / ⌘K: busca de qualquer lugar, até digitando num campo. Com folha ou diálogo aberto (inclusive a própria busca) não abre outra por cima.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!hasLayer) openSearch();
        return;
      }
      const s = shortcutFor(e);
      if (!s) return;
      // Com folha ou diálogo aberto, as teclas são dele
      if (hasLayer) return;
      if (s === "novo") {
        e.preventDefault();
        openNewAppointment();
        return;
      }
      if (s === "ajuda") {
        e.preventDefault();
        openShortcutsHelp();
        return;
      }
      if (s === "buscar") {
        const box = document.querySelector<HTMLElement>("[data-search]");
        if (box) {
          e.preventDefault();
          box.focus();
        }
        return;
      }
      if (pathname !== "/agenda") return;
      e.preventDefault();
      const today = todayStr();
      const d = params.get("d");
      const current = d && isDateStr(d) ? d : today;
      const next = s === "hoje" ? today : shiftDay(current, s === "anterior" ? -1 : 1);
      router.push(next === today ? "/agenda" : `/agenda?d=${next}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, pathname, params]);

  return null;
}
