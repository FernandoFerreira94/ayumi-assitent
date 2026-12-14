"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Drawer } from "vaul";
import { notify } from "@/components/feedback/toast";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon } from "@/components/ui/Icon";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import { ERROR_MESSAGES, type ErrorCode } from "@/lib/errors";
import { useMediaQuery } from "@/lib/use-media";
import { addProfessional, cancelInvite } from "./actions";
import {
  Dot,
  InvitePanel,
  ProfessionalSheet,
  RoleBadge,
  day,
  field,
  primary,
  type EditSection,
  type TeamMember,
} from "./ProfessionalSheet";
import { TeamProfile } from "./TeamProfile";
import { TeamRow, badgeOf } from "./TeamRow";

export type { TeamMember, MonthSummary, TeamRole } from "./ProfessionalSheet";

/** Gerente sem agenda própria (não atende): só o nome e o selo (sem o id do login, `access.managerRows`). */
export type TeamManager = { name: string };

type Sheet =
  | { kind: "new" }
  | { kind: "admin" }
  | { kind: "profile"; id: string }
  | { kind: "pro"; id: string; focus: EditSection };

/** Lista e perfil lado a lado: só a partir de `lg` (em 768 px, com o menu lateral, o perfil não caberia). */
const TWO_COLUMNS = "(min-width: 64rem)";

/**
 * Equipe (variação B da prancha): uma linha por pessoa com o resumo. No desktop o perfil de quem está selecionado
 * fica aberto ao lado; no celular (e tablet em pé) ele sobe numa folha. "Editar" abre a folha de edição na seção.
 */
export function TeamList({
  team,
  managers = [],
  adminInvites,
  canInviteAdmin,
  viewer = canInviteAdmin ? "owner" : "admin",
  commissionEnabled = false,
  monthLabel = "",
  chartLabels = [],
  teamMonths = [],
  openId,
}: {
  team: TeamMember[];
  managers?: TeamManager[];
  adminInvites: { id: string; expiresAt: string }[];
  canInviteAdmin: boolean;
  viewer?: "owner" | "admin";
  commissionEnabled?: boolean;
  monthLabel?: string;
  /** Os 6 meses do gráfico do perfil, do mais antigo ao atual */
  chartLabels?: string[];
  teamMonths?: number[];
  /** `?p=<id>` (atalho "Vínculo e comissão" da Gestão): o perfil dessa pessoa já vem aberto. */
  openId?: string;
}) {
  const router = useRouter();
  const side = useSheetSide();
  const wide = useMediaQuery(TWO_COLUMNS);
  const linked = openId && team.some((t) => t.id === openId) ? openId : null;
  const [selectedId, setSelectedId] = useState(linked);
  const [sheet, setSheet] = useState<Sheet | null>(linked ? { kind: "profile", id: linked } : null);
  const [open, setOpen] = useState(linked != null);
  const [key, setKey] = useState(0);

  const show = (s: Sheet) => {
    setSheet(s);
    setKey((k) => k + 1);
    setOpen(true);
  };
  const select = (id: string) => {
    setSelectedId(id);
    if (wide) setOpen(false);
    else show({ kind: "profile", id });
  };
  /** Salvar, cancelar ou desativar na edição volta ao perfil (ao lado no desktop, na folha no celular). */
  const done = () => {
    if (sheet?.kind === "pro" && !wide) show({ kind: "profile", id: sheet.id });
    else setOpen(false);
    router.refresh();
  };

  const actives = team.filter((t) => t.active);
  const selected = team.find((t) => t.id === selectedId) ?? actives[0] ?? team[0];
  const current = sheet?.kind === "pro" || sheet?.kind === "profile" ? team.find((t) => t.id === sheet.id) : undefined;

  const profile = (t: TeamMember) => (
    <TeamProfile
      t={t}
      viewer={viewer}
      commissionEnabled={commissionEnabled}
      teamMonths={teamMonths}
      chartLabels={chartLabels}
      monthLabel={monthLabel}
      onEdit={(focus) => show({ kind: "pro", id: t.id, focus })}
      onDeactivate={() => show({ kind: "pro", id: t.id, focus: "active" })}
      onChanged={() => router.refresh()}
      onBook={wide ? () => openNewAppointment({ professionalId: t.id }) : undefined}
    />
  );

  return (
    <>
      <div className="grid gap-3 lg:grid-cols-[minmax(300px,410px)_minmax(0,1fr)] lg:items-start lg:gap-5">
        <div className="grid min-w-0 gap-3">
          <button type="button" onClick={() => show({ kind: "new" })} className={primary}>
            <Icon name="plus" size={18} />
            Adicionar profissional
          </button>

          <ul className="glass grid gap-0.5 rounded-3xl p-1.5" aria-label="Equipe">
            {team.map((t) => (
              <li key={t.id} className="min-w-0">
                <TeamRow
                  t={t}
                  viewer={viewer}
                  commissionEnabled={commissionEnabled}
                  selected={wide && selected?.id === t.id}
                  onSelect={() => select(t.id)}
                />
              </li>
            ))}
            {managers.map((m, i) => (
              <li key={`gerente-${i}`} className="flex min-h-16 items-center gap-3 px-3 py-2.5">
                <Dot name={m.name} color={null} />
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{m.name}</b>
                  <span className="block truncate text-xs font-semibold text-muted">Recepção · não atende</span>
                </span>
                <RoleBadge role="admin" />
              </li>
            ))}
            {canInviteAdmin
              ? adminInvites.map((i) => (
                  <li key={i.id} className="flex min-h-16 items-center gap-3 px-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <b className="truncate">Gerente</b>
                        <RoleBadge role="pending" />
                      </span>
                      <span className="block truncate text-xs font-semibold text-muted">
                        Convite pendente até {day(i.expiresAt)}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="min-h-11 rounded-full px-3 text-sm font-bold text-fail"
                      onClick={async () => {
                        const res = await cancelInvite(i.id);
                        if (!res.ok) return notify.error(res.code);
                        router.refresh();
                      }}
                    >
                      Cancelar
                    </button>
                  </li>
                ))
              : null}
          </ul>

          {canInviteAdmin ? (
            <button
              type="button"
              onClick={() => show({ kind: "admin" })}
              className="flex min-h-11 items-center justify-center gap-1.5 justify-self-center rounded-full px-4 text-sm font-bold text-primary-text"
            >
              <Icon name="plus" size={16} />
              Convidar gerente
            </button>
          ) : null}
        </div>

        {wide && selected ? <div className="glass min-w-0 rounded-3xl p-5">{profile(selected)}</div> : null}
      </div>

      <Drawer.Root
        direction={side}
        repositionInputs={false}
        // No desktop o perfil já está na tela: a folha só serve para editar, adicionar e convidar
        open={open && !(wide && sheet?.kind === "profile")}
        onOpenChange={setOpen}
      >
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
          <Drawer.Content
            className={sheetClass(
              side,
              "fixed inset-x-0 bottom-0 mx-auto max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] overflow-y-auto rounded-t-3xl px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-4 outline-none",
              current ? "sheet sheet-solid z-50" : "sheet z-50",
            )}
          >
            <SidePanelClose />
            <Drawer.Handle className="mb-3 md:hidden" />
            {sheet?.kind === "profile" && current ? (
              <Drawer.Title className="sr-only">{current.name}</Drawer.Title>
            ) : sheet?.kind === "pro" && current ? (
              <Drawer.Title className="flex items-center gap-3 pb-3 text-xl font-bold">
                <Dot name={current.name} color={current.color} />
                <span className="min-w-0 flex-1 truncate">{current.name}</span>
                <RoleBadge role={badgeOf(current)} />
              </Drawer.Title>
            ) : (
              <Drawer.Title className="pb-1 text-xl font-bold">
                {sheet?.kind === "new" ? "Novo profissional" : "Convidar gerente"}
              </Drawer.Title>
            )}
            <Drawer.Description className="sr-only">Equipe do estabelecimento</Drawer.Description>
            {sheet?.kind === "new" ? <NewForm key={key} onDone={done} /> : null}
            {sheet?.kind === "admin" ? (
              <div className="grid gap-3 pb-2">
                <p className="text-sm font-semibold text-muted">
                  O gerente vê e edita a agenda de todos, mas não mexe em plano nem exclui o estabelecimento.
                </p>
                <InvitePanel key={key} target={{ role: "admin" }} onChanged={() => router.refresh()} />
              </div>
            ) : null}
            {sheet?.kind === "profile" && current ? profile(current) : null}
            {sheet?.kind === "pro" && current ? (
              <ProfessionalSheet
                key={key}
                pro={current}
                viewer={viewer}
                commissionEnabled={commissionEnabled}
                monthLabel={monthLabel}
                others={actives.filter((a) => a.id !== current.id)}
                focus={sheet.focus}
                onDone={done}
                onChanged={() => router.refresh()}
              />
            ) : null}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}

function NewForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid gap-3 pb-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (name.trim().length < 2) return setError("Informe o nome.");
        setBusy(true);
        const res = await addProfessional({ name });
        setBusy(false);
        if (!res.ok)
          return setError(res.code === "VALIDATION" ? "Informe o nome." : ERROR_MESSAGES[res.code as ErrorCode]);
        notify.success("Profissional adicionado", "Agora você pode mandar o convite para o app");
        onDone();
      }}
    >
      <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
        Nome
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          className={`${field} normal-case tracking-normal`}
        />
      </label>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-fail">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={busy} className={primary}>
        {busy ? "Salvando…" : "Adicionar"}
      </button>
    </form>
  );
}
