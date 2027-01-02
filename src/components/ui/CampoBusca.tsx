"use client";

import { useRef, type ComponentProps, type ReactNode } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { lugar } from "./Botao";
import { CampoVidro } from "./CampoVidro";
import { Icon } from "./Icon";
import { useTranslations } from "next-intl";

/**
 * Campo de buscar por nome. Sem a chave do vidro é o `<input type="search">` de sempre, com a mesma `className` (`icone`
 * é o desenho que a tela punha ao lado). Com ela, é o campo da lupa: pílula de vidro, lupa na frente e o x de limpar.
 */
export function CampoBusca({
  icone,
  pending = false,
  className,
  ...props
}: Omit<ComponentProps<"input">, "type"> & { icone?: ReactNode; pending?: boolean }) {
  const t = useTranslations("ui");
  const glass = useGlass();
  const campo = useRef<HTMLInputElement>(null);
  if (!glass)
    return (
      <>
        <input {...props} type="search" className={className} />
        {icone}
      </>
    );
  const limpar = () => {
    const el = campo.current!;
    // Pelo caminho do navegador, para o `onChange` da tela correr como se a pessoa apagasse
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.focus();
  };
  return (
    <CampoVidro className={`campo-busca ${lugar(className)}`}>
      <Icon name="search" size={20} className="campo-busca-lupa" />
      <input enterKeyHint="search" autoComplete="off" {...props} ref={campo} type="search" />
      {pending ? (
        <span className="spin campo-busca-roda" aria-hidden="true" />
      ) : props.value ? (
        <button type="button" onClick={limpar} aria-label={t("limparBusca")} className="campo-busca-x">
          <Icon name="close" size={16} />
        </button>
      ) : null}
    </CampoVidro>
  );
}
