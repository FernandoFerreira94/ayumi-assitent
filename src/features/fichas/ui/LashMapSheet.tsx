"use client";

import { useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { Switch } from "@/components/ui/Switch";
import { notify } from "@/components/feedback/toast";
import { saveFicha } from "../actions";
import { LASH_MAX_MM, LASH_MIN_MM, NEW_LASH, NOTES_MAX, nudgeLength, type LashData } from "../rules";
import { clearDraft, setDraft } from "./draft";
import { EyeMap } from "./EyeMap";

const chip =
  "escolha inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-3.5 text-sm font-bold transition-colors disabled:opacity-60 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary";

const TECHNIQUES: { value: LashData["technique"]; label: string }[] = [
  { value: "fio_a_fio", label: "Fio a fio" },
  { value: "volume_brasileiro", label: "Volume brasileiro" },
  { value: "russo", label: "Russo" },
  { value: "hibrido", label: "Híbrido" },
];
const EFFECTS: { value: NonNullable<LashData["effect"]>; label: string }[] = [
  { value: "natural", label: "Natural" },
  { value: "gatinho", label: "Gatinho" },
  { value: "boneca", label: "Boneca" },
  { value: "esquilo", label: "Esquilo" },
];
const CURLS: LashData["curl"][] = ["C", "CC", "D", "L"];
const THICKNESSES: LashData["thickness"][] = ["0.05", "0.07", "0.10"];
/** Do canto interno ao externo, na mesma ordem das 5 partes do EyeMap. */
const ZONE_LABEL = ["Canto interno", "Meio interno", "Centro", "Meio externo", "Canto externo"];

type Zone = 0 | 1 | 2 | 3 | 4;
type Eye = "right" | "left";

const label = "text-xs font-bold text-muted";

/**
 * Folha "Mapa de cílios": técnica, efeito, curvatura, espessura e o comprimento (mm) de cada uma das 5 partes do olho.
 * Fechar sem salvar guarda um rascunho do agendamento (se houver); salvar apaga o rascunho. `readOnly` mostra uma versão
 * antiga e oferece "Usar este mapa", que grava como versão nova.
 */
export function LashMapSheet({
  clientId,
  clientName,
  initial,
  appointmentId,
  nested,
  readOnly = false,
  open,
  onOpenChange,
  onSaved,
}: {
  clientId: string;
  clientName: string;
  initial: LashData | null;
  appointmentId?: string;
  nested: boolean;
  readOnly?: boolean;
  open: boolean;
  onOpenChange(v: boolean): void;
  onSaved(): void;
}) {
  const side = useSheetSide();
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  const [data, setData] = useState<LashData>(initial ?? NEW_LASH);
  const [eye, setEye] = useState<Eye>("right");
  const [zone, setZone] = useState<Zone>(2);
  const [saving, setSaving] = useState(false);

  // A cada abertura recomeça do mapa recebido (ajuste durante a renderização, sem efeito).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setData(initial ?? NEW_LASH);
      setEye("right");
      setZone(2);
    }
  }

  const same = data.left === null;
  const lengths = eye === "left" && data.left ? data.left : data.right;
  const current = lengths[zone];

  function change(next: boolean) {
    // Fechou sem salvar: o que foi digitado fica de rascunho para o aviso ao concluir o atendimento.
    if (!next && open && appointmentId && !readOnly) setDraft(appointmentId, "lash", data);
    onOpenChange(next);
  }

  function nudge(delta: 1 | -1) {
    setData((d) => nudgeLength(d, eye, zone, delta));
  }

  function toggleSame(next: boolean) {
    setData((d) => ({ ...d, left: next ? null : [...d.right] }));
    setEye("right");
  }

  function setNotes(value: string) {
    setData((d) => ({ ...d, notes: value }));
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    const { notes, effect, ...rest } = data;
    const payload: LashData = {
      ...rest,
      ...(effect ? { effect } : {}),
      ...(notes?.trim() ? { notes: notes.trim() } : {}),
    };
    try {
      const res = await saveFicha({ clientId, kind: "lash", data: payload, appointmentId });
      if (!res.ok) {
        notify.error(res.code, () => void save());
        return;
      }
      if (appointmentId) clearDraft(appointmentId);
      onSaved();
      onOpenChange(false);
    } catch {
      notify.error("UNKNOWN", () => void save());
    } finally {
      setSaving(false);
    }
  }

  return (
    <Root direction={side} repositionInputs={false} open={open} onOpenChange={change}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-16px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className={SHEET_SCROLL}>
            <Drawer.Title className="pb-1 pr-12 text-xl font-bold">Mapa de cílios</Drawer.Title>
            <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
              {clientName} · {readOnly ? "mapa anterior" : "hoje"}
            </Drawer.Description>

            <div className="grid gap-3">
              <p className={label}>Técnica</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Técnica">
                {TECHNIQUES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    disabled={readOnly}
                    aria-pressed={data.technique === t.value}
                    onClick={() => setData((d) => ({ ...d, technique: t.value }))}
                    className={chip}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <p className={label}>Efeito</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Efeito">
                {EFFECTS.map((e) => (
                  <button
                    key={e.value}
                    type="button"
                    disabled={readOnly}
                    aria-pressed={data.effect === e.value}
                    onClick={() => setData((d) => ({ ...d, effect: d.effect === e.value ? undefined : e.value }))}
                    className={chip}
                  >
                    {e.label}
                  </button>
                ))}
              </div>

              <p className={label}>Curvatura · espessura</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Curvatura e espessura">
                {CURLS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={readOnly}
                    aria-pressed={data.curl === c}
                    onClick={() => setData((d) => ({ ...d, curl: c }))}
                    className={chip}
                  >
                    {c}
                  </button>
                ))}
                {THICKNESSES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    disabled={readOnly}
                    aria-pressed={data.thickness === t}
                    onClick={() => setData((d) => ({ ...d, thickness: t }))}
                    className={chip}
                  >
                    {t.replace(".", ",")}
                  </button>
                ))}
              </div>

              {!same ? (
                <div className="flex gap-2" role="group" aria-label="Olho">
                  {(["right", "left"] as const).map((e) => (
                    <button
                      key={e}
                      type="button"
                      aria-pressed={eye === e}
                      onClick={() => setEye(e)}
                      className={`${chip} flex-1`}
                    >
                      {e === "right" ? "Olho direito" : "Olho esquerdo"}
                    </button>
                  ))}
                </div>
              ) : null}

              <EyeMap lengths={lengths} selected={zone} onSelect={(z) => setZone(z as Zone)} />

              <div className="glass flex items-center justify-between gap-3 rounded-2xl px-3 py-2">
                <Botao
                  type="button"
                  aria-label="Diminuir 1 mm"
                  disabled={readOnly || current <= LASH_MIN_MM}
                  onClick={() => nudge(-1)}
                  className="btn-glass grid size-12 place-content-center rounded-full text-2xl font-bold disabled:opacity-50"
                >
                  −
                </Botao>
                <div className="text-center" aria-live="polite">
                  <p className="text-xl font-bold">{current} mm</p>
                  <p className="text-xs font-semibold text-muted">{ZONE_LABEL[zone]}</p>
                </div>
                <Botao
                  type="button"
                  aria-label="Aumentar 1 mm"
                  disabled={readOnly || current >= LASH_MAX_MM}
                  onClick={() => nudge(1)}
                  className="btn-glass grid size-12 place-content-center rounded-full text-2xl font-bold disabled:opacity-50"
                >
                  +
                </Botao>
              </div>

              <div className="flex min-h-11 items-center justify-between gap-3 py-1">
                <span className="text-sm font-bold">Mesmo mapa nos dois olhos</span>
                <Switch checked={same} onChange={toggleSame} label="Mesmo mapa nos dois olhos" disabled={readOnly} />
              </div>

              <label className="grid gap-1 text-sm font-bold">
                Notas
                <textarea
                  value={data.notes ?? ""}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={NOTES_MAX}
                  rows={3}
                  readOnly={readOnly}
                  className="w-full rounded-2xl border px-4 py-3 text-base font-semibold"
                />
              </label>

              <Botao
                type="button"
                onClick={() => void save()}
                disabled={saving}
                aria-busy={saving}
                className="btn-tint flex min-h-12 w-full items-center justify-center rounded-full px-4 text-base font-bold disabled:opacity-60"
              >
                {saving ? "Salvando…" : readOnly ? "Usar este mapa" : "Salvar mapa"}
              </Botao>
            </div>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}
