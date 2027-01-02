"use client";

// Salvar em Liquid Glass. Só a conta com a chave baixa este arquivo (React.lazy em SaveButton).
import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
// Primeiro: desliga a fusão entre vidros vizinhos antes de o kit desenhar
import "@/components/ui/vidro-motor";
import { GlassActionButton } from "@/components/liquid-glass/glass-action-button";
import { useSlow } from "./SubmitButton";
import type { Salvar } from "./useSalvo";
import { useTranslations } from "next-intl";

/** Sem envio nesse tempo, o formulário barrou por um campo: o botão volta ao começo, sem dizer que falhou. */
const SEM_ENVIO_MS = 500;

/**
 * Botão de envio de verdade (Enter e a conferência do navegador seguem valendo). Quem diz que deu certo é o formulário,
 * por `useSalvo`; o envio que acaba sem isso é falha, e o motivo está no campo ou no aviso do topo.
 */
export function SaveGlass({
  label,
  pendingLabel,
  savedLabel,
  salvar,
  pending,
  disabled,
}: {
  label: string;
  pendingLabel: string;
  savedLabel: string;
  salvar: Salvar;
  pending?: boolean;
  disabled?: boolean;
}) {
  const t = useTranslations("ui");
  const status = useFormStatus();
  const busy = pending ?? status.pending;
  const slow = useSlow(busy);
  const falha = useRef<(() => void) | null>(null);
  const enviou = useRef(false);
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [volta, setVolta] = useState(0);

  useEffect(() => {
    if (busy) {
      enviou.current = true;
      return;
    }
    if (!enviou.current) return;
    enviou.current = false;
    // Com `salvo()` chamado, o botão já foi solto e mostra o resultado
    if (salvar.solta()) falha.current?.();
  }, [busy, salvar]);

  useEffect(
    () => () => {
      clearTimeout(espera.current);
      salvar.solta();
    },
    [salvar],
  );

  const salvarAgora = () =>
    new Promise<void>((ok, no) => {
      salvar.arma(ok);
      falha.current = () => no(new Error("não salvou"));
      clearTimeout(espera.current);
      espera.current = setTimeout(() => {
        if (!enviou.current && salvar.solta()) setVolta((v) => v + 1);
      }, SEM_ENVIO_MS);
    });

  return (
    <div
      className="grid justify-items-center gap-1"
      onClickCapture={(e) => {
        const form = (e.target as HTMLElement).closest("form");
        // Campo obrigatório vazio: o navegador mostra o balão dele, e o botão não começa a girar
        if (form && !form.noValidate && !form.checkValidity()) e.stopPropagation();
      }}
    >
      <GlassActionButton
        type="submit"
        size="lg"
        material="tinted"
        className="agendar-vidro"
        disabled={disabled}
        resetKey={volta}
        pendingLabel={pendingLabel.replace("…", "")}
        successLabel={savedLabel}
        errorLabel="Não salvou. Tentar de novo"
        onAction={salvarAgora}
      >
        {label}
      </GlassActionButton>
      <p role="status" className="min-h-4 text-center text-xs text-muted">
        {busy && slow ? t("demorando") : ""}
      </p>
    </div>
  );
}
