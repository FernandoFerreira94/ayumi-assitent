"use client";

import { useEffect, useRef, useState } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { applyMascot } from "@/components/brand/applyMascot";
import { DEFAULT_MASCOT, MASCOTS, type MascotKind } from "@/components/brand/mascots";
import { currentMascot, useMascotKind } from "@/components/brand/useMascotKind";
import { notify } from "@/components/feedback/toast";
import { saveMascot } from "@/features/salon/mascot-actions";
import { MascotChooser } from "@/features/salon/MascotChooser";
import { suggestedMascot } from "@/features/salon/mascot-suggest";
import type { Segment } from "@/features/salon/schema";
import { EntryScreen, PrimaryButton } from "./EntryScreen";

/**
 * Seu assistente: escolhe o mascote (e as cores do app) já no primeiro acesso. Opcional: quem pula fica com a Bolha.
 * A escolha aparece na hora (o app troca de cor) e só é salva no "Continuar"; Meu perfil troca depois.
 */
export function AssistantScreen({ segments, onBack, onDone }: { segments: Segment[]; onBack?: () => void; onDone: () => void }) {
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
      align="start"
      title="Escolha seu assistente"
      how={
        <>
          <p>Ele aparece no app e nos avisos, e as cores do app mudam junto. Só você vê a sua escolha.</p>
          <p>Dá para trocar depois, em Meu perfil.</p>
        </>
      }
      onSkip={skip}
      onBack={onBack}
      actions={
        <PrimaryButton onClick={confirm} busy={busy}>
          Continuar com {name}
        </PrimaryButton>
      }
    >
      <div aria-hidden="true" className="grid justify-items-center">
        <Mascot kind={kind} mood="happy" size={112} season={null} />
      </div>
      <MascotChooser current={kind} onPick={pick} segments={segments} />
    </EntryScreen>
  );
}
