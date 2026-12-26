"use client";

import { lazy, useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { notify } from "@/components/feedback/toast";
import { useGlass } from "@/features/glass/useGlass";
import { messageFor } from "@/lib/errors";
import { maskMoney } from "@/lib/money";
import { saveMonthlyGoal } from "./actions";
import { orOffline } from "@/lib/or-offline";
import { Reserva } from "@/components/ui/Reserva";

const GoalInput = lazy(() => import("./GoalInput").then((m) => ({ default: m.GoalInput })));

/** Folha para definir, mudar ou remover a meta do mês. Com meta, o gatilho é um "Editar meta" discreto. */
export function GoalSheet({ goalCents }: { goalCents: number | null }) {
  const side = useSheetSide();
  const glass = useGlass();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(goal: string, done: string) {
    setError(null);
    const fd = new FormData();
    fd.set("goal", goal);
    start(async () => {
      const res = await orOffline(saveMonthlyGoal(fd));
      if (res.ok) {
        notify.success(done);
        setOpen(false);
      } else if (res.code === "VALIDATION") setError("Informe um valor maior que zero.");
      else setError(messageFor(res.code));
    });
  }

  const field = (
    <label className="grid gap-1 text-sm font-bold">
      Meta (R$)
      <input
        name="goal"
        inputMode="numeric"
        value={value}
        onChange={(e) => setValue(maskMoney(e.target.value))}
        placeholder="0,00"
        className="min-h-13 w-full min-w-0 rounded-2xl border px-4 text-base font-semibold"
        aria-invalid={error !== null}
        autoComplete="off"
      />
    </label>
  );

  return (
    <Drawer.Root
      direction={side}
      repositionInputs={false}
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setError(null);
          setValue(goalCents ? maskMoney(String(goalCents)) : "");
        }
      }}
    >
      <Drawer.Trigger className="-my-2 inline-flex min-h-11 items-center text-xs font-bold text-primary-text">
        {goalCents === null ? "Definir meta" : "Editar meta"}
      </Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[92dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className="px-5 md:px-0">
            <Drawer.Title className="pb-1 text-xl font-bold">Meta do mês</Drawer.Title>
            <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
              Quanto você quer ganhar por mês. A barra mostra o quanto falta.
            </Drawer.Description>
          </div>
          <div className={SHEET_SCROLL}>
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                // Vazio não grava: remover meta é só pelo botão próprio, com aviso certo.
                if (!value) return setError("Informe um valor maior que zero.");
                submit(value, "Meta salva");
              }}
            >
              {glass ? (
                <Reserva fallback={field}>
                  <GoalInput value={value} onChange={setValue} invalid={error !== null} />
                </Reserva>
              ) : (
                field
              )}
              {error ? (
                <p role="alert" className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
                  {error}
                </p>
              ) : null}
              <Botao
                type="submit"
                disabled={pending}
                aria-busy={pending}
                className="btn-tint flex min-h-13 items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-70"
              >
                {pending ? <span className="spin" aria-hidden="true" /> : null}
                {pending ? "Salvando…" : "Salvar meta"}
              </Botao>
              {goalCents !== null ? (
                <Botao
                  type="button"
                  disabled={pending}
                  onClick={() => submit("", "Meta removida")}
                  className="btn-glass min-h-12 rounded-full px-4 text-sm font-bold text-fail disabled:opacity-70"
                >
                  Remover meta
                </Botao>
              ) : null}
            </form>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
