"use client";

import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Aba, Abas } from "@/components/ui/Abas";
import { BotaoLink, Botao } from "@/components/ui/Botao";
import { CampoVidro } from "@/components/ui/CampoVidro";
import { Cartao } from "@/components/ui/Cartao";
import { Icon, IconTile, TileTitle, type IconName, type Tint } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { Tubo } from "@/components/ui/Tubo";
import { Folha } from "@/features/public-booking/online/sheets";
import { orOffline } from "@/lib/or-offline";
import { saveAgentAction } from "../actions";
import { LEVEL_LABEL, LEVELS, RULES_MAX, type AgentPatch, type Level, type Levels } from "../config-rules";
import type { AgentView } from "../view";
import { EMOJI_LABEL, TONE_LABEL } from "../voice";
import { GuestList } from "./GuestList";
import { TestSheet } from "./TestSheet";
import { VoiceSheet } from "./VoiceSheet";

const CARD = "grid gap-3 rounded-[1.75rem] bg-surface px-4 py-4";
const TAB = "min-h-11 rounded-xl px-1 text-sm font-bold";
const ACTIONS: { key: keyof Levels; label: string; icon: IconName; tint: Tint }[] = [
  { key: "book", label: "Agendar", icon: "calendar", tint: "green" },
  { key: "reschedule", label: "Remarcar", icon: "reschedule", tint: "blue" },
  { key: "cancel", label: "Cancelar", icon: "close", tint: "red" },
];

function LevelRow({ label, icon, tint, value, onPick }: { label: string; icon: IconName; tint: Tint; value: Level; onPick: (v: Level) => void }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <TileTitle icon={icon} tint={tint} as="h3">
        {label}
      </TileTitle>
      <Abas papel="group" label={label} value={value} antes="grid grid-cols-3 gap-1 rounded-2xl bg-bg p-1" className="grid grid-cols-3">
        {LEVELS.map((l) => (
          <Aba
            key={l}
            on={value === l}
            aria-pressed={value === l}
            antes={`${TAB} ${value === l ? "bg-surface" : "text-muted"}`}
            className={TAB}
            onClick={() => value !== l && onPick(l)}
          >
            {LEVEL_LABEL[l]}
          </Aba>
        ))}
      </Abas>
    </div>
  );
}

/** Ajustes > Agenda automática: cada ajuste salva sozinho; se falhar, volta ao que estava. */
export function AgentScreen({ view }: { view: AgentView }) {
  const [config, setConfig] = useState(view.config);
  const [saving, setSaving] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [draft, setDraft] = useState(view.config.rules);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [testing, setTesting] = useState(false);
  const [askTest, setAskTest] = useState(false);
  const [tested, setTested] = useState(view.tested);
  const { usage } = view;

  async function save(patch: AgentPatch, done?: string) {
    const before = config;
    const { levels, ...rest } = patch;
    setConfig({ ...before, ...rest, levels: { ...before.levels, ...levels } });
    setSaving(true);
    const res = await orOffline(saveAgentAction(patch));
    setSaving(false);
    if (!res.ok) {
      setConfig(before);
      notify.error(res.code);
      return false;
    }
    if (done) notify.success(done);
    return true;
  }

  const turn = (enabled: boolean) => save({ enabled }, enabled ? "A IA está ligada" : "A IA está desligada");

  function openTest() {
    setAskTest(false);
    setTested(true);
    setTesting(true);
  }

  async function saveRules() {
    if (await save({ rules: draft }, "Regras salvas")) setRulesOpen(false);
  }

  const capped = usage.state === "capped";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {view.platformOn ? null : (
        <p role="status" className="rounded-2xl bg-soft px-4 py-3 text-sm font-bold">
          Ainda não está atendendo. Seus ajustes ficam salvos e valem quando a Bubbly ligar.
        </p>
      )}

      <Cartao aria-label="Atendimento" className={CARD}>
        <div className="flex min-h-12 items-center gap-3">
          <IconTile name="sparkles" tint="lavender" />
          <span className="min-w-0 flex-1">
            <b className="block">A IA atende no WhatsApp</b>
            <span className="block text-sm font-semibold text-muted">
              {view.whatsappOn ? (config.enabled ? "Ligada" : "Desligada") : "Conecte o WhatsApp para ligar"}
            </span>
          </span>
          <Switch
            checked={config.enabled}
            disabled={saving || (!view.whatsappOn && !config.enabled)}
            label="A IA atende no WhatsApp"
            onChange={(enabled) => (enabled && !tested && view.platformOn ? setAskTest(true) : void turn(enabled))}
          />
        </div>
        {view.whatsappOn ? null : (
          <BotaoLink href="/ajustes/whatsapp" className="btn-tint min-h-12 rounded-2xl px-4 font-bold">
            Conectar WhatsApp
          </BotaoLink>
        )}
        {view.platformOn ? (
          <Botao type="button" onClick={openTest} className="btn-tint min-h-12 rounded-2xl px-4 font-bold">
            Testar a IA
          </Botao>
        ) : null}
      </Cartao>

      <GuestList guests={view.guests} />

      <Cartao aria-label="O que a IA faz" className={CARD}>
        {ACTIONS.map((a) => (
          <LevelRow key={a.key} label={a.label} icon={a.icon} tint={a.tint} value={config.levels[a.key]} onPick={(v) => void save({ levels: { [a.key]: v } })} />
        ))}
      </Cartao>

      <Cartao aria-label="Quem a IA atende" className={CARD}>
        <div className="flex min-h-12 items-center gap-3">
          <IconTile name="users" tint="blue" />
          <span className="min-w-0 flex-1">
            <b className="block">Atender quem não está cadastrado</b>
            <span className="block text-sm font-semibold text-muted">Ligue só se este número for do trabalho.</span>
          </span>
          <Switch
            checked={config.guestsOn}
            disabled={saving}
            label="Atender quem não está cadastrado"
            onChange={(guestsOn) => void save({ guestsOn })}
          />
        </div>
        <button type="button" onClick={() => setVoiceOpen(true)} className="flex min-h-12 items-center gap-3 text-left">
          <IconTile name="sparkles" tint="pink" />
          <span className="min-w-0 flex-1">
            <b className="block">Jeito de falar</b>
            <span className="block truncate text-sm font-semibold text-muted">
              {TONE_LABEL[config.tone]}, emojis: {EMOJI_LABEL[config.emoji].toLowerCase()}
            </span>
          </span>
          <Icon name="chevronRight" size={16} className="text-muted" />
        </button>
        <div className="flex min-h-12 items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setDraft(config.rules);
              setRulesOpen(true);
            }}
            className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left"
          >
            <IconTile name="message" tint="orange" />
            <span className="min-w-0 flex-1">
              <b className="block">Minhas regras</b>
              <span className="block truncate text-sm font-semibold text-muted">{config.rules || "Toque para escrever"}</span>
            </span>
          </button>
          <Switch checked={config.rulesOn} disabled={saving} label="Usar minhas regras" onChange={(rulesOn) => void save({ rulesOn })} />
        </div>
      </Cartao>

      <Cartao aria-label="Conversas do mês" className={CARD}>
        <p className="flex items-baseline justify-between gap-3">
          <b>Conversas do mês</b>
          <span className="text-sm font-bold text-muted">
            <span className="text-2xl text-primary-text">{usage.used}</span> de {usage.limit}
          </span>
        </p>
        <Tubo
          label="Conversas do mês"
          now={usage.used}
          max={usage.limit}
          pct={Math.min(100, Math.round((usage.used / usage.limit) * 100))}
          color={usage.state === "ok" ? "var(--primary)" : "#f59e0b"}
          roxo={usage.state === "ok"}
          className="h-3 overflow-hidden rounded-full bg-bg"
        />
        {capped ? (
          <p role="status" className="text-sm font-bold">
            A IA parou de atender até 1º de {usage.resetsOn}. Os lembretes continuam.
          </p>
        ) : null}
      </Cartao>

      <Folha
        aberta={askTest}
        fecha={() => setAskTest(false)}
        titulo="Teste antes de ligar"
        desc="Converse com a IA como se fosse um cliente. Nada é gravado nem enviado."
        rodape={
          <div className="grid gap-2">
            <Botao type="button" onClick={openTest} className="btn-tint min-h-13 w-full rounded-2xl px-4 font-bold">
              Testar
            </Botao>
            <Botao
              type="button"
              onClick={() => {
                setAskTest(false);
                void turn(true);
              }}
              className="btn-glass min-h-13 w-full rounded-2xl px-4 font-bold"
            >
              Ligar agora
            </Botao>
          </div>
        }
      >
        {null}
      </Folha>

      <VoiceSheet open={voiceOpen} onClose={() => setVoiceOpen(false)} voice={config} onPick={(patch) => void save(patch)} />

      <TestSheet open={testing} onClose={() => setTesting(false)} />

      <Folha
        aberta={rulesOpen}
        fecha={() => setRulesOpen(false)}
        titulo="Minhas regras"
        desc="Ex.: Não atendo criança. Sábado só com sinal."
        rodape={
          <Botao type="button" onClick={() => void saveRules()} aria-busy={saving} disabled={saving} className="btn-tint min-h-13 w-full rounded-2xl px-4 font-bold">
            {saving ? "Salvando…" : "Salvar"}
          </Botao>
        }
      >
        <CampoVidro className="rounded-2xl!">
          <textarea
            aria-label="Minhas regras"
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, RULES_MAX))}
            rows={6}
            className="relative w-full resize-none rounded-2xl border border-line bg-transparent px-4 py-3 text-base in-[.campo-vidro]:border-transparent"
          />
        </CampoVidro>
        <p className="text-right text-sm font-semibold text-muted">
          {draft.length} de {RULES_MAX}
        </p>
      </Folha>
    </div>
  );
}
