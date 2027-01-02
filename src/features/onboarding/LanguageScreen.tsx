"use client";

import { useState, useSyncExternalStore } from "react";
import { notify } from "@/components/feedback/toast";
import { saveLocale } from "@/i18n/actions";
import { ensureShown } from "@/i18n/ensureShown";
import { DEFAULT_LOCALE, suggestLocale, type Locale } from "@/i18n/locales";
import { LanguageList } from "@/i18n/ui/LanguageList";
import { TEXTOS } from "@/i18n/ui/textos";
import { EntryScreen, PrimaryButton } from "./EntryScreen";

const never = () => () => {};
const fromDevice = () => suggestLocale(navigator.languages, Intl.DateTimeFormat().resolvedOptions().timeZone);

/** Primeiro contato: em que idioma a Bolha fala. Vem marcado pelo aparelho; tocar só marca, "Continuar" salva. */
export function LanguageScreen({ saved, onDone }: { saved: Locale | null; onDone: () => void }) {
  const suggested = useSyncExternalStore(never, fromDevice, () => DEFAULT_LOCALE);
  const [picked, setPicked] = useState<Locale | null>(saved);
  const [busy, setBusy] = useState(false);
  const value = picked ?? suggested;

  async function confirm() {
    setBusy(true);
    // Gravar o cookie no servidor já atualiza a página no idioma escolhido
    const res = await saveLocale(value).catch(() => null);
    setBusy(false);
    if (!res?.ok) return notify.error(res ? res.code : "NETWORK", () => void confirm());
    onDone();
    ensureShown(value);
  }

  return (
    <EntryScreen
      step="language"
      pose="espia"
      humor="happy"
      title={TEXTOS[value].pergunta}
      leaveLabel={TEXTOS[value].sair}
      actions={
        <PrimaryButton onClick={confirm} busy={busy}>
          {TEXTOS[value].continuar}
        </PrimaryButton>
      }
    >
      <LanguageList value={value} onChange={setPicked} disabled={busy} />
    </EntryScreen>
  );
}
