"use client";

// Peças da ficha no Liquid Glass. Só a conta com a chave baixa este arquivo (React.lazy em quem usa).
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import { GlassCounter } from "@/components/liquid-glass/glass-counter";
import { GlassMenu, GlassMenuContent, GlassMenuItem, GlassMenuTrigger } from "@/components/liquid-glass/glass-menu";
import { GlassPhotoCard } from "@/components/liquid-glass/glass-photo-card";
import { GlassProgress } from "@/components/liquid-glass/glass-progress";
import type { ServiceColor } from "@/features/services/catalog";
import { hoursLine, nowLabel } from "./overview";
import { Dot, RoleBadge, type TeamMember } from "./ProfessionalSheet";
import { badgeOf } from "./TeamRow";

/**
 * Capa do perfil (Liquid Photo Card, prancha 11): o retrato no alto e a legenda de vidro com o nome e como a pessoa está
 * agora; a seta sobe o resto. A foto salva tem 256 px: grande ela só serve de fundo desfocado, nítida é a redonda.
 */
export function GlassRetrato({
  t,
  tone,
  fundo,
  cores,
  bond,
}: {
  t: TeamMember;
  tone: ServiceColor;
  fundo: string;
  cores: ReactNode;
  bond: string | null;
}) {
  const now = t.active ? t.overview?.now : ({ kind: "inactive" } as const);
  const agora = now && now.kind !== "invite" ? nowLabel(now) : null;
  const badge = badgeOf(t);
  const papel = badge === "admin" || badge === "reception" ? badge : null;
  const horas = hoursLine(t.hours);
  return (
    <GlassPhotoCard
      className="h-68 w-full rounded-3xl [&_button]:size-11 [&_h3]:text-xl [&_h3]:font-bold"
      title={t.name}
      meta={agora ?? bond ?? undefined}
      details={
        <div className="grid justify-items-start gap-1.5 font-semibold">
          {papel ? <RoleBadge role={papel} /> : null}
          {agora && bond ? <p>{bond}</p> : null}
          <p className="flex items-center gap-1.5">
            <Icon name="clock" size={16} />
            {horas}
          </p>
        </div>
      }
      media={
        <div aria-hidden="true" className="relative" style={{ background: fundo }}>
          {t.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- rota autenticada: o otimizador não manda o cookie
            <img src={t.photoUrl} alt="" className="absolute inset-0 size-full scale-125 blur-xl" />
          ) : (
            cores
          )}
          <span
            className="absolute left-1/2 top-6 -translate-x-1/2 rounded-full p-1"
            style={{ background: `var(--svc-${tone})` }}
          >
            <span className="flex rounded-full bg-surface">
              <Dot name={t.name} color={t.color} photoUrl={t.photoUrl} size="2xl" />
            </span>
          </span>
        </div>
      }
    />
  );
}

export function GlassActions({
  first,
  owner,
  whatsapp,
  gestao,
  onBook,
  onDeactivate,
}: {
  first: string;
  owner: boolean;
  whatsapp: string | null;
  gestao: boolean;
  onBook: () => void;
  onDeactivate: () => void;
}) {
  const router = useRouter();
  const [menu, setMenu] = useState(false);

  // Dentro da folha o Esc chega primeiro a ela: pega antes (janela, na captura) e fecha só o menu
  useEffect(() => {
    if (!menu) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setMenu(false);
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [menu]);

  return (
    <div className="grid gap-2">
      <GlassButton
        material="tinted"
        size="lg"
        onClick={onBook}
        className="w-full bg-primary text-white"
        icon={<Icon name="calendar" size={18} />}
        iconPosition="start"
      >
        Agendar
      </GlassButton>
      {owner ? null : (
        <div className="flex gap-2">
          {whatsapp ? (
            <GlassButton asChild size="lg" icon={<Icon name="chat" size={18} />} iconPosition="start">
              <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1">
                WhatsApp
              </a>
            </GlassButton>
          ) : null}
          <div className="flex min-w-0 flex-1">
            <GlassMenu open={menu} onOpenChange={setMenu}>
              <GlassMenuTrigger className="w-full">
                <Icon name="more" size={18} />
                Mais
              </GlassMenuTrigger>
              <GlassMenuContent align="end" data-pro-menu="">
                {gestao ? (
                  <GlassMenuItem onClick={() => router.push("/gestao")}>
                    <Icon name="forecast" size={18} />
                    Ver na Gestão
                  </GlassMenuItem>
                ) : null}
                <GlassMenuItem data-ajuda="desativar-profissional" onClick={onDeactivate} className="text-fail">
                  <Icon name="userX" size={18} />
                  Desativar {first}
                </GlassMenuItem>
              </GlassMenuContent>
            </GlassMenu>
          </div>
        </div>
      )}
    </div>
  );
}

export function GlassInvite({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <GlassButton onClick={onClick} className="min-h-11">
      {label}
    </GlassButton>
  );
}

export function GlassMoney({ cents }: { cents: number }) {
  const digits = cents % 100 === 0 ? 0 : 2;
  return (
    <GlassCounter
      value={cents / 100}
      locales="pt-BR"
      format={{ style: "currency", currency: "BRL", minimumFractionDigits: digits, maximumFractionDigits: digits }}
    />
  );
}

export function GlassOccupancy({ pct, color }: { pct: number; color: string }) {
  return <GlassProgress value={pct} label="Ocupação da agenda" fillClassName={color} />;
}

export { CoresVidro as GlassColors } from "@/components/ui/CoresVidro";
