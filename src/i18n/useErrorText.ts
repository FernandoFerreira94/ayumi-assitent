"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import type { ErrorCode } from "@/lib/errors";

/** `messageFor` no idioma da pessoa, para as telas já traduzidas. */
export function useErrorText() {
  const t = useTranslations("erros");
  return useCallback((code: ErrorCode | undefined) => t(t.has(code ?? "UNKNOWN") ? (code ?? "UNKNOWN") : "UNKNOWN"), [t]);
}
