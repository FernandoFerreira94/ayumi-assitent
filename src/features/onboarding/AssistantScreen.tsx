"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { applyMascot } from "@/components/brand/applyMascot";
import { DEFAULT_MASCOT, MASCOTS, type MascotKind } from "@/components/brand/mascots";
import { currentMascot, useMascotKind } from "@/components/brand/useMascotKind";
import { notify } from "@/components/feedback/toast";
import { saveMascot } from "@/features/salon/mascot-actions";
import { MascotChooser, MascotOption } from "@/features/salon/MascotChooser";
import { firstMascots, suggestedMascot } from "@/features/salon/mascot-suggest";
import type { Segment } from "@/features/salon/schema";
import { EntryScreen, LinkButton, PrimaryButton } from "./EntryScreen";

/**
 * Seu assistente: escolhe o mascote (e as cores do app) já no primeiro acesso. Opcional: quem pula fica com a Bolha.
 * A escolha aparece na hora (o app troca de cor) e só é salva no "Continuar"; Meu perfil troca depois.
 */
export function AssistantScreen({
  firstName,
  segments,
  onBack,
  onDone,
}: {
  firstName: string;
  segments: Segment[];
  onBack?: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("entrada");
  const saved = useMascotKind();
  // O que valia antes de qualquer prévia, para o "Pular". `saved` muda junto com a prévia (vem do <html>)
  const before = useRef<MascotKind>(DEFAULT_MASCOT);
  // Sem toque, segue o aparelho (que só responde depois da hidratação); barbearia já começa no Topete
  const [picked, setKind] = useState<MascotKind | null>(null);
  const kind = picked ?? suggestedMascot(saved, segments);
  useEffect(() => {
    before.current = currentMascot();
    // Só prévia: salva no "Continuar"
    const start = suggestedMascot(before.current, segments);
    if (start !== before.current) applyMascot(start, false);
    // só na entrada da tela
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [busy, setBusy] = useState(false);
  const [todos, setTodos] = useState(false);
  // Quem escolheu em "Ver todos" continua vendo a escolha na lista curta
  const poucos = firstMascots(segments);
  if (!poucos.includes(kind)) poucos[poucos.length - 1] = kind;
  const name = MASCOTS.find((m) => m.id === kind)?.name ?? "Bolha";

  function pick(next: MascotKind) {
    setKind(next);
    applyMascot(next, false);
  }

  function skip() {
    applyMascot(before.current, false);
    onDone();
  }

  async function confirm() {
    // Salva sempre: o que o aparelho mostra pode ser só a prévia, ou a escolha de outra conta
    setBusy(true);
    const res = await saveMascot(kind).catch(() => null);
    setBusy(false);
    if (!res?.ok) return notify.error(res ? res.code : "NETWORK", () => void confirm());
    applyMascot(kind);
    onDone();
  }

  return (
    <EntryScreen
      step="assistant"
      pose="espia"
      humor="happy"
      title={firstName ? t("assistente.prazer", { nome: firstName }) : t("assistente.prazerSem")}
      texto={t("assistente.texto")}
      how={
        <>
          <p>{t("assistente.como1")}</p>
          <p>{t("assistente.como2")}</p>
        </>
      }
      onSkip={skip}
      onBack={onBack}
      actions={
        <>
          <PrimaryButton onClick={confirm} busy={busy}>
            {t("assistente.continuarCom", { nome: name })}
          </PrimaryButton>
          <LinkButton onClick={() => setTodos((v) => !v)}>{todos ? t("assistente.menos") : t("assistente.todos")}</LinkButton>
        </>
      }
    >
      {todos ? (
        <MascotChooser current={kind} onPick={pick} segments={segments} />
      ) : (
        <ul aria-label={t("assistente.lista")} className="grid grid-cols-3 gap-2">
          {poucos.map((id) => (
            <li key={id}>
              <MascotOption m={MASCOTS.find((m) => m.id === id)!} current={kind} onPick={pick} />
            </li>
          ))}
        </ul>
      )}
    </EntryScreen>
  );
}
