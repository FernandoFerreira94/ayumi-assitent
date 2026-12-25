"use client";

import { useRef, useState } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { CampoVidro } from "@/components/ui/CampoVidro";
import { Icon } from "@/components/ui/Icon";
import { personNameInput } from "@/features/salon/schema";
import { EntryScreen, PrimaryButton } from "./EntryScreen";
import { DOT_STEPS, PROFILE_DOTS } from "./steps";

const input = "min-h-13 w-full min-w-0 rounded-full border px-5 text-base font-semibold";

/** Entrada › Você: nome (obrigatório) e sobrenome em dois campos; ao salvar, viram `tenants.owner_name`. */
export function EntryYou({
  initial,
  profileOnly,
  onBack,
  onContinue,
}: {
  initial: { firstName: string; lastName: string };
  profileOnly: boolean;
  onBack?: () => void;
  onContinue: (person: { firstName: string; lastName: string }) => void;
}) {
  const [first, setFirst] = useState(initial.firstName);
  const [last, setLast] = useState(initial.lastName);
  const [field, setField] = useState<"firstName" | "lastName" | null>(null);
  const firstRef = useRef<HTMLInputElement>(null);
  const lastRef = useRef<HTMLInputElement>(null);
  const dots = profileOnly ? PROFILE_DOTS : DOT_STEPS;

  function submit() {
    const p = personNameInput.safeParse({ firstName: first, lastName: last });
    if (!p.success) {
      const key = (p.error.issues[0]?.path[0] as "firstName" | "lastName") ?? "firstName";
      setField(key);
      requestAnimationFrame(() => (key === "lastName" ? lastRef : firstRef).current?.focus());
      return;
    }
    setField(null);
    onContinue({ firstName: p.data.firstName, lastName: p.data.lastName });
  }

  return (
    <EntryScreen
      step="you"
      dots={dots}
      onBack={onBack}
      title="Como você se chama?"
      icon={{ name: "user", tint: "lavender" }}
      how={
        <>
          <p>É assim que o Bubbly fala com você no app.</p>
          <p>Você muda quando quiser em Meu perfil.</p>
        </>
      }
      actions={
        <PrimaryButton onClick={submit}>
          <Icon name="arrowRight" size={22} />
          Continuar
        </PrimaryButton>
      }
    >
      <div className="entry-art">
        <Mascot size={96} mood={field ? "worried" : "happy"} idle />
      </div>
      <div className="glass grid w-full gap-3 rounded-[1.75rem] p-5">
        <div className="grid gap-1">
          <label htmlFor="entry-first" className="grid gap-1 text-sm font-bold">
            Nome
            <CampoVidro>
              <input
                ref={firstRef}
                id="entry-first"
                name="firstName"
                autoComplete="given-name"
                autoCapitalize="words"
                value={first}
                onChange={(e) => {
                  setFirst(e.target.value);
                  if (field === "firstName") setField(null);
                }}
                placeholder="Ex.: Carla"
                className={input}
                aria-invalid={field === "firstName"}
                aria-describedby={field === "firstName" ? "entry-first-err" : undefined}
              />
            </CampoVidro>
          </label>
          {field === "firstName" ? (
            <span id="entry-first-err" role="alert" className="text-xs font-semibold text-primary-text">
              Informe seu nome
            </span>
          ) : null}
        </div>
        <div className="grid gap-1">
          <label htmlFor="entry-last" className="grid gap-1 text-sm font-bold">
            Sobrenome
            <CampoVidro>
              <input
                ref={lastRef}
                id="entry-last"
                name="lastName"
                autoComplete="family-name"
                autoCapitalize="words"
                value={last}
                onChange={(e) => {
                  setLast(e.target.value);
                  if (field === "lastName") setField(null);
                }}
                placeholder="Ex.: Mendes"
                className={input}
                aria-invalid={field === "lastName"}
                aria-describedby={field === "lastName" ? "entry-last-err" : undefined}
              />
            </CampoVidro>
          </label>
          {field === "lastName" ? (
            <span id="entry-last-err" role="alert" className="text-xs font-semibold text-primary-text">
              Sobrenome muito longo
            </span>
          ) : null}
        </div>
      </div>
    </EntryScreen>
  );
}
