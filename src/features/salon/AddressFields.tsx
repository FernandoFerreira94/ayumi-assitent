"use client";

import { useEffect, useRef, useState } from "react";
import { CampoVidro } from "@/components/ui/CampoVidro";
import { CampoLista } from "@/components/ui/CampoLista";
import { messageFor } from "@/lib/errors";
import { cepDigits, maskCep, UFS, type StudioAddress } from "./address";
import { lookupCep } from "./address-actions";
import { orOffline } from "@/lib/or-offline";

const input = "min-h-13 w-full min-w-0 rounded-2xl border px-4 text-base font-semibold";

export const ADDRESS_FIELD_ERRORS: Record<string, string> = {
  cep: "Digite o CEP com 8 números.",
  street: "Informe a rua.",
  number: "Informe o número (ou s/n).",
  district: "Informe o bairro.",
  city: "Informe a cidade.",
  state: "Escolha a UF.",
};

/**
 * Campos do endereço com a busca de CEP: servem ao sheet de Ajustes > Estabelecimento e à tela aberta do primeiro acesso.
 * `error` é o nome do campo com problema (cep, street, number...); a mensagem sai daqui.
 */
export function AddressFields({
  value,
  onChange,
  error,
}: {
  value: StudioAddress;
  onChange: (next: StudioAddress) => void;
  error?: string;
}) {
  const [cepState, setCepState] = useState<"idle" | "loading" | "found" | "error">("idle");
  const [cepError, setCepError] = useState("");
  const numberRef = useRef<HTMLInputElement>(null);
  const lastCep = useRef(cepDigits(value.cep));
  // A resposta do CEP chega depois: mescla sobre o valor mais novo, não sobre o do clique
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  const set = (k: keyof StudioAddress, v: string) => onChange({ ...latest.current, [k]: v });

  async function onCep(raw: string) {
    const masked = maskCep(raw);
    set("cep", masked);
    const d = cepDigits(masked);
    if (d.length !== 8 || d === lastCep.current) return;
    lastCep.current = d;
    setCepState("loading");
    setCepError("");
    const res = await orOffline(lookupCep(d));
    if (cepDigits(masked) !== lastCep.current) return;
    if (!res.ok) {
      setCepState("error");
      setCepError(messageFor(res.code));
      return;
    }
    setCepState("found");
    const cur = latest.current;
    onChange({
      ...cur,
      cep: maskCep(res.data.cep),
      street: res.data.street || cur.street,
      district: res.data.district || cur.district,
      city: res.data.city || cur.city,
      state: res.data.state || cur.state,
    });
    // CEP de cidade pequena vem sem rua: aí o foco fica na rua
    if (res.data.street) requestAnimationFrame(() => numberRef.current?.focus());
  }

  return (
    <div className="grid gap-3">
      <label className="grid gap-1 text-sm font-bold">
        CEP
        <CampoVidro>
          <input
            name="cep"
            inputMode="numeric"
            autoComplete="postal-code"
            placeholder="00000-000"
            value={value.cep}
            onChange={(e) => void onCep(e.target.value)}
            maxLength={9}
            className={input}
            aria-invalid={error === "cep" || cepState === "error"}
            aria-describedby="cep-status"
          />
        </CampoVidro>
      </label>
      <p id="cep-status" aria-live="polite" className="min-h-5 text-sm font-semibold text-muted">
        {cepState === "loading"
          ? "Buscando o CEP…"
          : cepState === "found"
            ? "Endereço encontrado. Confira e ponha o número."
            : cepState === "error"
              ? cepError
              : ""}
      </p>
      <label className="grid gap-1 text-sm font-bold">
        Rua
        <CampoVidro>
          <input
            name="street"
            autoComplete="address-line1"
            value={value.street}
            onChange={(e) => set("street", e.target.value)}
            maxLength={120}
            className={input}
            aria-invalid={error === "street"}
          />
        </CampoVidro>
      </label>
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
        <label className="grid gap-1 text-sm font-bold">
          Número
          <CampoVidro>
            <input
              ref={numberRef}
              name="number"
              inputMode="text"
              placeholder="430 ou s/n"
              value={value.number}
              onChange={(e) => set("number", e.target.value)}
              maxLength={10}
              className={input}
              aria-invalid={error === "number"}
            />
          </CampoVidro>
        </label>
        <label className="grid gap-1 text-sm font-bold">
          Complemento
          <CampoVidro>
            <input
              name="complement"
              autoComplete="address-line2"
              placeholder="Sala 2 (opcional)"
              value={value.complement}
              onChange={(e) => set("complement", e.target.value)}
              maxLength={60}
              className={input}
            />
          </CampoVidro>
        </label>
      </div>
      <label className="grid gap-1 text-sm font-bold">
        Bairro
        <CampoVidro>
          <input
            name="district"
            value={value.district}
            onChange={(e) => set("district", e.target.value)}
            maxLength={80}
            className={input}
            aria-invalid={error === "district"}
          />
        </CampoVidro>
      </label>
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
        <label className="grid gap-1 text-sm font-bold">
          Cidade
          <CampoVidro>
            <input
              name="city"
              autoComplete="address-level2"
              value={value.city}
              onChange={(e) => set("city", e.target.value)}
              maxLength={80}
              className={input}
              aria-invalid={error === "city"}
            />
          </CampoVidro>
        </label>
        <label className="grid gap-1 text-sm font-bold">
          UF
          <CampoLista<string>
            name="state"
            ariaLabel="UF"
            value={value.state}
            onChange={(uf) => set("state", uf)}
            className={input}
            aria-invalid={error === "state"}
            opcoes={[{ value: "", label: "–" }, ...UFS.map((uf) => ({ value: uf, label: uf }))]}
          />
        </label>
      </div>
      {error ? (
        <p role="alert" className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
          {ADDRESS_FIELD_ERRORS[error] ?? messageFor("VALIDATION")}
        </p>
      ) : null}
    </div>
  );
}
