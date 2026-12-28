"use client";

import { useEffect, useRef, useState } from "react";
import { Botao } from "@/components/ui/Botao";
import { CampoVidro } from "@/components/ui/CampoVidro";
import { Folha } from "@/features/public-booking/online/sheets";
import { messageFor } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";
import type { Proposal } from "../proposal";
import { testAgentAction } from "../test-actions";

type Line = { role: "in" | "out"; text: string };
/** O servidor aceita até 40 linhas; o modelo lê as 10 últimas. */
const SENT = 20;

/** Conversa de teste: a pessoa escreve como cliente novo e a IA responde com a agenda de verdade, sem gravar nada. */
export function TestSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [pending, setPending] = useState<Proposal | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Com chaves: em navegador novo scrollIntoView devolve uma Promise, e o React a chamaria como limpeza
    end.current?.scrollIntoView?.({ block: "end" });
  }, [lines, busy, error]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setText("");
    setError(null);
    setBusy(true);
    setLines((l) => [...l, { role: "in", text: body }]);
    const res = await orOffline(testAgentAction({ history: lines.slice(-SENT), text: body, pending }));
    setBusy(false);
    if (!res.ok) {
      // O texto volta para o campo, para tentar de novo sem digitar
      setLines((l) => l.slice(0, -1));
      setText(body);
      setError(messageFor(res.code));
      return;
    }
    setLines((l) => [...l, { role: "out", text: res.data.text }]);
    setPending(res.data.pending);
  }

  return (
    <Folha
      aberta={open}
      fecha={onClose}
      titulo="Testar a IA"
      desc="Escreva como se fosse um cliente novo."
      rodape={
        <form onSubmit={(e) => void send(e)} className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <CampoVidro className="rounded-2xl!">
              <input
                aria-label="Mensagem de teste"
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={1000}
                autoComplete="off"
                enterKeyHint="send"
                placeholder="Tem horário quinta?"
                className="relative min-h-12 w-full rounded-2xl border border-line bg-transparent px-4 text-base in-[.campo-vidro]:border-transparent"
              />
            </CampoVidro>
          </div>
          <Botao type="submit" disabled={busy || !text.trim()} aria-busy={busy} className="btn-tint min-h-12 rounded-2xl px-4 font-bold">
            Enviar
          </Botao>
        </form>
      }
    >
      <p role="note" className="sticky top-0 z-10 rounded-2xl bg-soft px-4 py-3 text-center text-sm font-bold">
        Teste: nada é gravado nem enviado
      </p>
      <div aria-live="polite" aria-busy={busy} className="flex min-h-40 flex-col gap-1.5">
        {lines.map((l, i) => (
          <p
            key={i}
            className={`max-w-[82%] whitespace-pre-wrap break-words rounded-xl px-3 py-1.5 text-[15px] leading-5 shadow-sm ${
              l.role === "in" ? "self-end rounded-tr-sm bg-chat-out" : "self-start rounded-tl-sm bg-soft"
            }`}
          >
            {l.text}
          </p>
        ))}
        {busy ? <p className="self-start rounded-xl bg-soft px-3 py-1.5 text-sm font-semibold text-muted">A IA está escrevendo…</p> : null}
        {error ? (
          <p role="alert" className="text-center text-sm font-semibold text-fail">
            {error}
          </p>
        ) : null}
        <div ref={end} />
      </div>
    </Folha>
  );
}
