"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Drawer } from "vaul";
import { notify } from "@/components/feedback/toast";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import { ERROR_MESSAGES, type ErrorCode } from "@/lib/errors";
import { addProfessional, cancelInvite } from "./actions";
import { payoutLine } from "./payout";
import {
  Dot,
  InvitePanel,
  ProfessionalSheet,
  RoleBadge,
  bondLine,
  day,
  field,
  primary,
  Radio,
  quiet,
  type TeamMember,
} from "./ProfessionalSheet";

export type { TeamMember, MonthSummary, TeamRole } from "./ProfessionalSheet";

/** Gerente ou recepção sem agenda própria: só nome e papel (sem o id do login, `access.managerRows`). */
export type TeamManager = { name: string; role: "admin" | "reception" };

type NewRole = "professional" | "reception" | "admin";
const NEW_ROLES: { role: NewRole; title: string; sub: string }[] = [
  { role: "professional", title: "Profissional", sub: "Atende clientes. Vê só a própria agenda." },
  { role: "reception", title: "Recepção", sub: "Agenda para todas e recebe no balcão." },
  { role: "admin", title: "Gerente", sub: "Cuida da equipe e da agenda. Sem valores do salão." },
];

type Sheet = { kind: "new" } | { kind: "pro"; id: string } | { kind: "admin" };

/** Linha embaixo do nome: o vínculo (só a dona recebe) ou "atende", mais o acesso quando ainda não entra no app. */
function subtitle(t: TeamMember, viewer: "owner" | "admin"): string {
  if (!t.active) return "Desativado";
  const base =
    t.role === "owner"
      ? viewer === "owner"
        ? "Você · atende"
        : "Responsável · atende"
      : t.role === "reception"
        ? "recepção · atende"
        : t.terms
          ? bondLine(t.terms)
          : "atende";
  if (t.access) return base;
  return t.invitedUntil ? `${base} · convite até ${day(t.invitedUntil)}` : `${base} · sem acesso ao app`;
}

/** Selo: o papel do login; sem login, convite pendente ou profissional. */
const badgeOf = (t: TeamMember) => t.role ?? (t.invitedUntil ? "pending" : "professional");

function MonthCell({ t }: { t: TeamMember }) {
  if (!t.month || t.month.balanceCents === 0) return <span className="text-muted">—</span>;
  return t.month.direction === "pay_professional" ? (
    <b className="text-primary-text">pagar {formatBRL(t.month.balanceCents)}</b>
  ) : (
    <b className="text-ok">receber {formatBRL(-t.month.balanceCents)}</b>
  );
}

/**
 * Equipe (prancha tela 1 e desktop): selo de papel em cada linha e, para a dona, o vínculo e o mês. No celular é
 * uma lista; no desktop, uma tabela. Tocar abre a folha da profissional (painel à direita no desktop).
 */
export function TeamList({
  team,
  managers = [],
  adminInvites,
  admins,
  canInviteAdmin,
  viewer = canInviteAdmin ? "owner" : "admin",
  commissionEnabled = false,
  monthLabel = "",
  openId,
}: {
  team: TeamMember[];
  managers?: TeamManager[];
  adminInvites: { id: string; expiresAt: string; role?: "admin" | "reception" }[];
  admins: number;
  canInviteAdmin: boolean;
  viewer?: "owner" | "admin";
  commissionEnabled?: boolean;
  monthLabel?: string;
  /** `?p=<id>` (atalho "Vínculo e comissão" da Gestão): a folha dessa profissional já abre. */
  openId?: string;
}) {
  const router = useRouter();
  const side = useSheetSide();
  const linked = openId && team.some((t) => t.id === openId) ? openId : null;
  const [sheet, setSheet] = useState<Sheet | null>(linked ? { kind: "pro", id: linked } : null);
  const [open, setOpen] = useState(linked != null);
  const [key, setKey] = useState(0);

  const show = (s: Sheet) => {
    setSheet(s);
    setKey((k) => k + 1);
    setOpen(true);
  };
  const done = () => {
    setOpen(false);
    router.refresh();
  };

  const current = sheet?.kind === "pro" ? team.find((t) => t.id === sheet.id) : undefined;
  const actives = team.filter((t) => t.active);
  const money = viewer === "owner";

  return (
    <>
      <div className="grid gap-3">
        <button type="button" onClick={() => show({ kind: "new" })} className={`${primary} md:w-auto md:justify-self-end md:px-6`}>
          <Icon name="plus" size={18} />
          Adicionar pessoa
        </button>

        {/* Celular e tablet em pé: lista */}
        <ul className="overflow-hidden rounded-2xl border border-line bg-surface md:hidden" aria-label="Equipe">
          {team.map((t) => (
            <li key={t.id} className="border-t border-line first:border-t-0">
              <button
                type="button"
                onClick={() => show({ kind: "pro", id: t.id })}
                className={`flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left ${t.active ? "" : "opacity-55"}`}
              >
                <Dot name={t.name} color={t.color} />
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{t.name}</b>
                  <span className="block truncate text-sm font-semibold text-muted">{subtitle(t, viewer)}</span>
                </span>
                <RoleBadge role={badgeOf(t)} />
              </button>
            </li>
          ))}
          {managers.map((m, i) => (
            <li key={`gerente-${i}`} className="flex min-h-16 items-center gap-3 border-t border-line px-4 py-3">
              <Dot name={m.name} color={null} />
              <span className="min-w-0 flex-1">
                <b className="block truncate">{m.name}</b>
                <span className="block truncate text-sm font-semibold text-muted">não atende</span>
              </span>
              <RoleBadge role={m.role} />
            </li>
          ))}
        </ul>

        {/* Desktop: tabela (a gerente não vê Vínculo nem as colunas de dinheiro) */}
        <div className="glass hidden overflow-hidden rounded-[1.75rem] md:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-xs font-bold uppercase tracking-wide text-muted">
                <th className="px-5 py-3">Pessoa</th>
                <th className="px-3 py-3">Papel</th>
                {money ? <th className="px-3 py-3">Vínculo</th> : <th className="px-3 py-3">Acesso</th>}
                {money ? <th className="px-3 py-3">Como recebe</th> : null}
                {money ? <th className="px-3 py-3 text-right">Recebido</th> : null}
                {money ? <th className="px-5 py-3 text-right">Este mês</th> : null}
              </tr>
            </thead>
            <tbody>
              {team.map((t) => (
                <tr
                  key={t.id}
                  className={`cursor-pointer border-t border-line font-semibold hover:bg-soft/50 ${t.active ? "" : "opacity-55"}`}
                  onClick={() => show({ kind: "pro", id: t.id })}
                >
                  <td className="px-5 py-3">
                    <button
                      type="button"
                      className="flex min-h-11 items-center gap-3 text-left font-bold"
                      onClick={(e) => {
                        e.stopPropagation();
                        show({ kind: "pro", id: t.id });
                      }}
                    >
                      <Dot name={t.name} color={t.color} size="sm" />
                      {t.name}
                    </button>
                  </td>
                  <td className="px-3 py-3">
                    <RoleBadge role={badgeOf(t)} />
                  </td>
                  <td className="px-3 py-3 text-muted">
                    {money
                      ? t.role === "owner"
                        ? "—"
                        : t.terms
                          ? bondLine(t.terms)
                          : "—"
                      : !t.active
                        ? "Desativado"
                        : t.access
                          ? "Entra no app"
                          : t.invitedUntil
                            ? `Convite até ${day(t.invitedUntil)}`
                            : "Sem acesso"}
                  </td>
                  {money ? (
                    <td className="max-w-48 truncate px-3 py-3 text-muted">
                      {t.role === "owner" ? "—" : payoutLine(t.payout)}
                    </td>
                  ) : null}
                  {money ? (
                    <td className="px-3 py-3 text-right tabular-nums">
                      {t.month ? formatBRL(t.month.receivedCents) : <span className="text-muted">—</span>}
                    </td>
                  ) : null}
                  {money ? (
                    <td className="px-5 py-3 text-right tabular-nums">
                      <MonthCell t={t} />
                    </td>
                  ) : null}
                </tr>
              ))}
              {managers.map((m, i) => (
                <tr key={`gerente-${i}`} className="border-t border-line font-semibold">
                  <td className="px-5 py-3">
                    <span className="flex items-center gap-3 font-bold">
                      <Dot name={m.name} color={null} size="sm" />
                      {m.name}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <RoleBadge role={m.role} />
                  </td>
                  <td className="px-3 py-3 text-muted">não atende</td>
                  {money ? <td className="px-3 py-3 text-muted">—</td> : null}
                  {money ? <td className="px-3 py-3 text-right text-muted">—</td> : null}
                  {money ? <td className="px-5 py-3 text-right text-muted">—</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {canInviteAdmin ? (
          <section className="grid gap-2 rounded-2xl border border-line bg-surface p-4" aria-label="Gerentes">
            <p className="font-bold">Gerentes</p>
            <p className="text-sm font-semibold text-muted">
              {admins === 0 ? "Nenhum gerente ainda." : admins === 1 ? "1 gerente com acesso." : `${admins} gerentes com acesso.`}{" "}
              O gerente vê e edita a agenda de todos, mas não mexe em plano nem exclui o estabelecimento.
            </p>
            {adminInvites.map((i) => (
              <div key={i.id} className="flex items-center justify-between gap-2 text-sm font-semibold">
                <span>
                  Convite {i.role === "reception" ? "de recepção " : ""}pendente até {day(i.expiresAt)}
                </span>
                <button
                  type="button"
                  className="min-h-11 rounded-full px-3 font-bold text-fail"
                  onClick={async () => {
                    const res = await cancelInvite(i.id);
                    if (!res.ok) return notify.error(res.code);
                    router.refresh();
                  }}
                >
                  Cancelar
                </button>
              </div>
            ))}
            <button type="button" onClick={() => show({ kind: "admin" })} className={quiet}>
              Convidar gerente
            </button>
          </section>
        ) : null}
      </div>

      <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={setOpen}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
          <Drawer.Content
            className={sheetClass(
              side,
              "fixed inset-x-0 bottom-0 mx-auto max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] overflow-y-auto rounded-t-3xl px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-4 outline-none",
              sheet?.kind === "pro" ? "sheet sheet-solid z-50" : "sheet z-50",
            )}
          >
            <SidePanelClose />
            <Drawer.Handle className="mb-3 md:hidden" />
            {sheet?.kind === "pro" && current ? (
              <Drawer.Title className="flex items-center gap-3 pb-3 text-xl font-bold">
                <Dot name={current.name} color={current.color} />
                <span className="min-w-0 flex-1 truncate">{current.name}</span>
                <RoleBadge role={badgeOf(current)} />
              </Drawer.Title>
            ) : (
              <Drawer.Title className="pb-1 text-xl font-bold">
                {sheet?.kind === "new" ? "Adicionar pessoa" : "Convidar gerente"}
              </Drawer.Title>
            )}
            <Drawer.Description className="sr-only">Equipe do estabelecimento</Drawer.Description>
            {sheet?.kind === "new" ? (
              <NewForm key={key} canAddAdmin={canInviteAdmin} onDone={done} onChanged={() => router.refresh()} />
            ) : null}
            {sheet?.kind === "admin" ? <InvitePanel key={key} target={{ role: "admin" }} onChanged={() => router.refresh()} /> : null}
            {sheet?.kind === "pro" && current ? (
              <ProfessionalSheet
                key={key}
                pro={current}
                viewer={viewer}
                commissionEnabled={commissionEnabled}
                monthLabel={monthLabel}
                others={actives.filter((a) => a.id !== current.id)}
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

/**
 * "Adicionar pessoa" (prancha tela E). Profissional entra na equipe e o convite sai depois, na folha dela.
 * Recepção e gerente já recebem o link; com "Também atende clientes" ganham agenda própria antes do convite.
 */
function NewForm({ canAddAdmin, onDone, onChanged }: { canAddAdmin: boolean; onDone: () => void; onChanged: () => void }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<NewRole>("professional");
  const [serves, setServes] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Agenda já criada: se o convite falhar, tentar de novo não cria outra
  const [createdId, setCreatedId] = useState<string | null>(null);
  const roles = NEW_ROLES.filter((r) => r.role !== "admin" || canAddAdmin);

  async function createAgenda(): Promise<string | null> {
    if (createdId) return createdId;
    if (name.trim().length < 2) {
      setError("Informe o nome.");
      return null;
    }
    const res = await addProfessional({ name });
    if (!res.ok) {
      setError(res.code === "VALIDATION" ? "Informe o nome." : ERROR_MESSAGES[res.code as ErrorCode]);
      return null;
    }
    setCreatedId(res.data.id);
    return res.data.id;
  }

  return (
    <form
      className="grid gap-3 pb-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (role !== "professional") return;
        setBusy(true);
        const id = await createAgenda();
        setBusy(false);
        if (!id) return;
        notify.success("Profissional adicionado", "Agora você pode mandar o convite para o app");
        onDone();
      }}
    >
      <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
        Nome
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          maxLength={60}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          className={`${field} normal-case tracking-normal`}
        />
      </label>
      <div role="radiogroup" aria-label="O que essa pessoa faz no salão?" className="grid gap-2">
        {roles.map((r) => (
          <Radio
            key={r.role}
            name="novo-papel"
            checked={role === r.role}
            onChange={() => setRole(r.role)}
            title={r.title}
            sub={r.sub}
          />
        ))}
      </div>
      {role !== "professional" ? (
        <label className="flex min-h-14 items-center gap-3 rounded-2xl border border-line px-4 py-2">
          <input type="checkbox" checked={serves} onChange={(e) => setServes(e.target.checked)} className="size-5 accent-primary" />
          <span className="min-w-0 flex-1">
            <b className="block">Também atende clientes</b>
            <span className="block text-sm font-semibold text-muted">Ganha agenda própria e aparece nas vagas.</span>
          </span>
        </label>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm font-semibold text-fail">
          {error}
        </p>
      ) : null}
      {role === "professional" ? (
        <button type="submit" disabled={busy} className={primary}>
          {busy ? "Salvando…" : "Adicionar"}
        </button>
      ) : (
        <InvitePanel
          key={`${role}-${serves}`}
          name={name}
          onChanged={onChanged}
          target={async () => {
            if (!serves) return { role };
            const professionalId = await createAgenda();
            return professionalId ? { role, professionalId } : null;
          }}
        />
      )}
    </form>
  );
}
