"use client";

import { useEffect } from "react";
import { clearOfflineCopy, saveOfflineCopy } from "./copy";

const EVERY_MS = 5 * 60_000;

/** Mantém em dia a cópia da agenda que aparece sem internet. Não desenha nada. */
export function OfflineCopy({ owner }: { owner: string }) {
  useEffect(() => {
    const save = () => void saveOfflineCopy(owner);
    const saveIfVisible = () => {
      if (document.visibilityState === "visible") save();
    };
    save();
    // Ao voltar e também ao sair do app: o que acabou de ser marcado já entra na cópia
    document.addEventListener("visibilitychange", save);
    window.addEventListener("online", save);
    const timer = setInterval(saveIfVisible, EVERY_MS);
    return () => {
      document.removeEventListener("visibilitychange", save);
      window.removeEventListener("online", save);
      clearInterval(timer);
    };
  }, [owner]);
  return null;
}

/** No login não há conta aberta: apaga a cópia de quem saiu por qualquer caminho (inclusive sessão vencida). */
export function ClearOfflineCopy() {
  useEffect(clearOfflineCopy, []);
  return null;
}
