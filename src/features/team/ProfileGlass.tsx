"use client";

// Peças da ficha no Liquid Glass. Só a conta com a chave baixa este arquivo (React.lazy em quem usa).
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import { GlassCounter } from "@/components/liquid-glass/glass-counter";
import { GlassMenu, GlassMenuContent, GlassMenuItem, GlassMenuTrigger } from "@/components/liquid-glass/glass-menu";
import { GlassProgress } from "@/components/liquid-glass/glass-progress";
import { GlassSwatches } from "@/components/liquid-glass/glass-swatches";
import { SERVICE_COLORS, type ServiceColor } from "@/features/services/catalog";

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
                <GlassMenuItem onClick={onDeactivate} className="text-fail">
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

const css = (c: ServiceColor) => `var(--svc-${c})`;

export function GlassColors({ value, onChange }: { value: ServiceColor | null; onChange: (c: ServiceColor) => void }) {
  return (
    <GlassSwatches
      aria-label="Cor"
      className="justify-self-start"
      value={value ? css(value) : ""}
      onValueChange={(v) => {
        const picked = (Object.keys(SERVICE_COLORS) as ServiceColor[]).find((k) => css(k) === v);
        if (picked) onChange(picked);
      }}
      colors={(Object.entries(SERVICE_COLORS) as [ServiceColor, string][]).map(([k, label]) => ({ value: css(k), label }))}
    />
  );
}
