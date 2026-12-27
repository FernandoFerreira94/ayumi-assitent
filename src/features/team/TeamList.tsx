"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Botao } from "@/components/ui/Botao";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon } from "@/components/ui/Icon";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import { DEFAULT_HOURS, type Day } from "@/features/hours/slots";
import { useMediaQuery } from "@/lib/use-media";
import { ERROR_MESSAGES, type ErrorCode } from "@/lib/errors";
import { SeatUpgradeSheet } from "./SeatUpgradeSheet";
import { addProfessional, cancelInvite } from "./actions";
import { NewProfessionalForm } from "./NewProfessionalForm";
import { ProClientsBlock } from "./ProClientsBlock";
import {
  Dot,
  InvitePanel,
  ProfessionalSheet,
  RoleBadge,
  day,
  primary,
  quiet,
  Radio,
  type EditSection,
  type TeamMember,
} from "./ProfessionalSheet";
import { field } from "./styles";
import { TeamProfile } from "./TeamProfile";
import { TeamRow, badgeOf } from "./TeamRow";
import { orOffline } from "@/lib/or-offline";

export type { TeamMember, MonthSummary, TeamRole } from "./ProfessionalSheet";

/** Gerente ou recepção sem agenda própria: só nome e papel (sem o id do login, `access.managerRows`). */
export type TeamManager = { name: string; role: "admin" | "reception" };

type NewRole = "professional" | "reception" | "admin";
const NEW_ROLES: { role: NewRole; title: string; sub: string }[] = [
  { role: "professional", title: "Profissional", sub: "Atende clientes. Vê só a própria agenda." },
  { role: "reception", title: "Recepção", sub: "Agenda para todas e recebe no balcão." },
  { role: "admin", title: "Gerente", sub: "Cuida da equipe e da agenda. Sem valores do salão." },
];

type Sheet =
  | { kind: "new" }
  | { kind: "admin" }
  | { kind: "profile"; id: string }
  | { kind: "clients"; id: string }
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
  salonWeek = DEFAULT_HOURS,
  billingOn = false,
}: {
  team: TeamMember[];
  managers?: TeamManager[];
  adminInvites: { id: string; expiresAt: string; role?: "admin" | "reception"; locked?: boolean }[];
  canInviteAdmin: boolean;
  viewer?: "owner" | "admin";
  commissionEnabled?: boolean;
  monthLabel?: string;
  /** Os 6 meses do gráfico do perfil, do mais antigo ao atual */
  chartLabels?: string[];
  teamMonths?: number[];
  /** `?p=<id>` (atalho "Vínculo e comissão" da Gestão): o perfil dessa pessoa já vem aberto. */
  openId?: string;
  /** Expediente do salão (o da profissional padrão): o que o CLT novo copia. */
  salonWeek?: Day[];
  /** Cobrança valendo para a conta (ligada e sem cortesia): sem vaga, a troca de plano passa pelo pagamento. */
  billingOn?: boolean;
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
    if ((sheet?.kind === "pro" || sheet?.kind === "clients") && !wide) show({ kind: "profile", id: sheet.id });
    else setOpen(false);
    router.refresh();
  };

  const actives = team.filter((t) => t.active);
  const selected = team.find((t) => t.id === selectedId) ?? actives[0] ?? team[0];
  const current = sheet?.kind === "pro" || sheet?.kind === "profile" || sheet?.kind === "clients" ? team.find((t) => t.id === sheet.id) : undefined;

  const profile = (t: TeamMember) => (
    <TeamProfile
      t={t}
      viewer={viewer}
      commissionEnabled={commissionEnabled}
      activeCount={actives.length}
      teamMonths={teamMonths}
      chartLabels={chartLabels}
      monthLabel={monthLabel}
      onEdit={(focus) => show({ kind: "pro", id: t.id, focus })}
      onDeactivate={() => show({ kind: "pro", id: t.id, focus: "active" })}
      onClients={() => show({ kind: "clients", id: t.id })}
      onBook={() => {
        setOpen(false);
        openNewAppointment({ professionalId: t.id });
      }}
    />
  );

  return (
    <>
      <div className="grid gap-3 lg:grid-cols-[minmax(300px,410px)_minmax(0,1fr)] lg:items-start lg:gap-5">
        <div className="grid min-w-0 gap-3">
          <Botao acao type="button" onClick={() => show({ kind: "new" })} className={primary}>
            <Icon name="plus" size={18} />
            Adicionar pessoa
          </Botao>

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
                  <span className="block truncate text-xs font-semibold text-muted">não atende</span>
                </span>
                <RoleBadge role={m.role} />
              </li>
            ))}
            {canInviteAdmin
              ? adminInvites.map((i) => (
                  <li key={i.id} className="flex min-h-16 items-center gap-3 px-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <b className="truncate">{i.role === "reception" ? "Recepção" : "Gerente"}</b>
                        <RoleBadge role={i.locked ? "locked" : "pending"} />
                      </span>
                      <span className="block truncate text-xs font-semibold text-muted">
                        {i.locked ? "Código errado 5 vezes" : `Convite pendente até ${day(i.expiresAt)}`}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="min-h-11 rounded-full px-3 text-sm font-bold text-fail"
                      onClick={async () => {
                        const res = await orOffline(cancelInvite(i.id));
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
            // O vaul ouve o Esc no documento: com o "Mais" aberto, o Esc fecha só o menu
            onEscapeKeyDown={(e) => {
              if (document.querySelector("[data-pro-menu]")) e.preventDefault();
            }}
            className={sheetClass(
              side,
              "fixed inset-x-0 bottom-0 mx-auto max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl px-5 pt-4 outline-none",
              current
                ? "sheet sheet-solid z-50 flex flex-col"
                : sheet?.kind === "new"
                  ? "sheet z-50 flex flex-col md:!w-[min(760px,100vw)]"
                  : "sheet z-50 flex flex-col",
            )}
          >
            <SidePanelClose />
            <Drawer.Handle className="mb-3 shrink-0 md:hidden" />
            {/* A rolagem fica num filho: o vaul põe touch-action: none na folha e, se ela mesma rolar, o iPhone trava */}
            {/* A rolagem ocupa a margem da folha: o vidro dos campos vaza alguns px e sem folga a folha anda de lado */}
            <div data-testid="team-sheet-scroll" className={`${SHEET_SCROLL} -mx-5 md:-mx-2 md:!px-2`}>
              {sheet?.kind === "profile" && current ? (
                <Drawer.Title className="sr-only">{current.name}</Drawer.Title>
              ) : (sheet?.kind === "pro" || sheet?.kind === "clients") && current ? (
                <Drawer.Title className="flex items-center gap-3 pb-3 text-xl font-bold">
                  <Dot name={current.name} color={current.color} photoUrl={current.photoUrl} />
                  <span className="min-w-0 flex-1 truncate">{current.name}</span>
                  <RoleBadge role={badgeOf(current)} />
                </Drawer.Title>
              ) : (
                <Drawer.Title className="flex items-center gap-3 pb-3 text-xl font-bold">
                  {sheet?.kind === "new" ? (
                    <span
                      aria-hidden="true"
                      className="grid size-10 place-items-center rounded-2xl bg-primary text-white"
                    >
                      <Icon name="userPlus" size={20} />
                    </span>
                  ) : null}
                  {sheet?.kind === "new" ? "Adicionar pessoa" : "Convidar gerente"}
                </Drawer.Title>
              )}
              <Drawer.Description className="sr-only">Equipe do estabelecimento</Drawer.Description>
              {sheet?.kind === "new" ? (
                <NewForm
                  key={key}
                  salonWeek={salonWeek}
                  canAddAdmin={canInviteAdmin}
                  seats={{ billingOn, canManage: viewer === "owner" }}
                  onDone={done}
                  onChanged={() => router.refresh()}
                />
              ) : null}
              {sheet?.kind === "admin" ? (
                <div className="grid gap-3 pb-2">
                  <p className="text-sm font-semibold text-muted">
                    O gerente vê e edita a agenda de todos, mas não mexe em plano nem exclui o estabelecimento.
                  </p>
                  <InvitePanel key={key} target={{ role: "admin" }} onChanged={() => router.refresh()} />
                </div>
              ) : null}
              {sheet?.kind === "profile" && current ? profile(current) : null}
              {sheet?.kind === "clients" && current?.clients ? (
                <div className="grid gap-3 pb-2">
                  <ProClientsBlock
                    professionalId={current.id}
                    clients={current.clients}
                    onChanged={() => router.refresh()}
                  />
                  <button type="button" onClick={done} className={quiet}>
                    Voltar
                  </button>
                </div>
              ) : null}
              {sheet?.kind === "pro" && current ? (
                <ProfessionalSheet
                  key={key}
                  pro={current}
                  viewer={viewer}
                  commissionEnabled={commissionEnabled}
                  monthLabel={monthLabel}
                  others={actives.filter((a) => a.id !== current.id)}
                  focus={sheet.focus}
                  billingOn={billingOn}
                  onDone={done}
                  onChanged={() => router.refresh()}
                />
              ) : null}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}

/**
 * "Adicionar pessoa" (prancha tela E). Profissional tem o cadastro completo, com o convite enviado no mesmo toque.
 * Recepção e gerente recebem o link; com "Também atende clientes" ganham agenda própria antes do convite.
 */
function NewForm({
  salonWeek,
  canAddAdmin,
  seats,
  onDone,
  onChanged,
}: {
  salonWeek: Day[];
  canAddAdmin: boolean;
  seats: { billingOn: boolean; canManage: boolean };
  onDone: () => void;
  onChanged: () => void;
}) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<NewRole>("professional");
  const [serves, setServes] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Agenda já criada: se o convite falhar, tentar de novo não cria outra
  const [createdId, setCreatedId] = useState<string | null>(null);
  // Plano sem vaga: a folha de troca abre por cima e, trocado o plano, o cadastro se repete com o mesmo nome
  const [seatLimit, setSeatLimit] = useState<number | null>(null);
  const roles = NEW_ROLES.filter((r) => r.role !== "admin" || canAddAdmin);

  async function createAgenda(): Promise<string | null> {
    if (createdId) return createdId;
    if (name.trim().length < 2) {
      setError("Informe o nome.");
      return null;
    }
    const res = await orOffline(addProfessional({ name }));
    if (!res.ok) {
      if (res.code === "BILLING_SEATS_FULL") {
        setSeatLimit(Number(res.field) || 1);
        return null;
      }
      setError(res.code === "VALIDATION" ? "Informe o nome." : ERROR_MESSAGES[res.code as ErrorCode]);
      return null;
    }
    setCreatedId(res.data.id);
    return res.data.id;
  }

  const picker = (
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
  );

  if (role === "professional")
    return (
      <NewProfessionalForm
        salonWeek={salonWeek}
        seats={seats}
        onDone={onDone}
        onChanged={onChanged}
        rolePicker={picker}
      />
    );

  return (
    <div className="grid gap-3 pb-2">
      <SeatUpgradeSheet
        open={seatLimit !== null}
        onOpenChange={(v) => !v && setSeatLimit(null)}
        limit={seatLimit ?? 1}
        billingOn={seats.billingOn}
        canManage={seats.canManage}
      />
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
      {picker}
      <label className="flex min-h-14 items-center gap-3 rounded-2xl border border-line px-4 py-2">
        <input
          type="checkbox"
          checked={serves}
          onChange={(e) => setServes(e.target.checked)}
          className="size-5 accent-primary"
        />
        <span className="min-w-0 flex-1">
          <b className="block">Também atende clientes</b>
          <span className="block text-sm font-semibold text-muted">Ganha agenda própria e aparece nas vagas.</span>
        </span>
      </label>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-fail">
          {error}
        </p>
      ) : null}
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
    </div>
  );
}
