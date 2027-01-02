"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Aba, Abas } from "@/components/ui/Abas";
import { Cartao } from "@/components/ui/Cartao";
import { IconTile } from "@/components/ui/Icon";
import type { Locale } from "@/i18n/locales";
import { LanguageSheet } from "@/i18n/ui/LanguageSheet";
import { NOMES, TEXTOS } from "@/i18n/ui/textos";
import { ConnectionsAccordion } from "./ConnectionsAccordion";
import { pendencias } from "./pendencias";
import { abaDe, type AbaAjustes, SECTIONS, type SectionKey } from "./sections";
import { RowContent, SettingsRow } from "./SettingsList";
import type { SettingsGroupData } from "./summary";
import { useLiveLines } from "./use-live-lines";
import { useTranslations } from "next-intl";

const botao = "btn-tint flex min-h-11 shrink-0 items-center rounded-full px-5 text-sm font-bold";
const antes =
  "min-h-11 flex-1 rounded-full px-2 text-sm font-bold text-muted transition-colors aria-selected:bg-primary aria-selected:text-on-primary aria-selected:shadow-sm";

/**
 * Ajustes em abas: o que falta resolver no topo, depois Conexões, Atendimento e Conta. A aba mora em `?aba=`, para o
 * voltar de uma seção cair onde a pessoa estava. Os painéis ficam montados: trocar de aba não refaz o WhatsApp.
 */
export function AjustesAbas({
  groups,
  bodies,
  device,
  language,
}: {
  groups: SettingsGroupData[];
  bodies: Partial<Record<SectionKey, ReactNode>>;
  /** O que é deste aparelho (atualizar, bloqueio, instalar, tour), no fim da aba Conta. */
  device: ReactNode;
  /** Idioma em uso; sem valor, a linha não aparece. */
  language?: Locale;
}) {
  const lines = useLiveLines(groups.flatMap((g) => g.lines));
  const t = useTranslations("ajustes");
  const [open, setOpen] = useState<SectionKey | null>(null);
  const params = useSearchParams();
  const [pickingLanguage, setPickingLanguage] = useState(params.get("idioma") === "1");
  const aba = abaDe(
    params.get("aba"),
    groups.map((g) => g.aba),
  );
  const falta = pendencias(lines, t);

  /** Sem navegação: o Next lê a URL nova em `useSearchParams` (o estado `null` é o que faz ele perceber). */
  function troca(nova: AbaAjustes) {
    const url = new URL(window.location.href);
    if (nova === groups[0]?.aba) url.searchParams.delete("aba");
    else url.searchParams.set("aba", nova);
    window.history.replaceState(null, "", url);
  }

  return (
    <div className="grid gap-4">
      {falta.length ? (
        <Cartao aria-labelledby="ajustes-falta" className="glass rounded-[1.75rem] p-4">
          <h2 id="ajustes-falta" className="text-lg font-bold">
            {falta.length === 1 ? t("falta.uma") : t("falta.varias", { n: falta.length })}
          </h2>
          <ul>
            {falta.map((p) => {
              const s = SECTIONS[p.section];
              const titulo = t(`secoes.${p.section}`);
              const rotulo = `${p.action}: ${titulo}`;
              return (
                <li key={p.section} className="flex items-center gap-3 pt-3">
                  <IconTile name={s.icon} tint={s.tint} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold leading-tight">{titulo}</span>
                    <span className="block text-sm font-semibold text-wait">{p.text}</span>
                  </span>
                  {p.href ? (
                    <Link href={p.href} aria-label={rotulo} className={botao}>
                      {p.action}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      aria-label={rotulo}
                      className={botao}
                      onClick={() => {
                        troca("conexoes");
                        setOpen(p.section);
                      }}
                    >
                      {p.action}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </Cartao>
      ) : null}

      <Abas papel="tablist" label={t("assunto")} value={aba} antes="glass flex gap-1 rounded-full p-1">
        {groups.map((g) => (
          <Aba
            key={g.aba}
            role="tab"
            id={`tab-${g.aba}`}
            aria-controls={`painel-${g.aba}`}
            aria-selected={aba === g.aba}
            on={aba === g.aba}
            antes={antes}
            className="flex-1 px-2 text-sm"
            onClick={() => troca(g.aba)}
          >
            {g.title}
          </Aba>
        ))}
      </Abas>

      {groups.map((g) => {
        const desta = lines.filter((l) => g.lines.some((x) => x.section === l.section));
        return (
          <div key={g.aba} role="tabpanel" id={`painel-${g.aba}`} aria-labelledby={`tab-${g.aba}`} hidden={aba !== g.aba}>
            {g.aba === "conexoes" ? (
              <ConnectionsAccordion lines={desta} bodies={bodies} open={open} onOpen={setOpen} />
            ) : (
              <ul aria-label={g.title} className="linhas-soltas">
                {desta.map((l) => (
                  <SettingsRow key={l.section} section={l.section} status={l.status} todo={l.todo} />
                ))}
                {language && g.aba === "conta" ? (
                  <li>
                    <button
                      type="button"
                      data-ajuda="idioma"
                      className="linha-solta w-full text-left"
                      onClick={() => setPickingLanguage(true)}
                    >
                      <RowContent grande icon="chat" tint="blue" title={TEXTOS[language].linha} status={NOMES[language]} />
                    </button>
                  </li>
                ) : null}
              </ul>
            )}
            {g.aba === "conta" ? <div className="linhas-soltas is-aparelho">{device}</div> : null}
          </div>
        );
      })}
      {language ? <LanguageSheet open={pickingLanguage} onOpenChange={setPickingLanguage} current={language} /> : null}
    </div>
  );
}
