"use client";

// Escolha de cor numa peça só. Só a conta com a chave baixa este arquivo (React.lazy em quem usa).
import "./vidro-motor";
import { GlassSwatches } from "@/components/liquid-glass/glass-swatches";
import { SERVICE_COLORS, type ServiceColor } from "@/features/services/catalog";

const css = (c: ServiceColor) => `var(--svc-${c})`;
const CORES = Object.entries(SERVICE_COLORS) as [ServiceColor, string][];

export function CoresVidro({
  label = "Cor",
  value,
  onChange,
}: {
  label?: string;
  value: ServiceColor | null;
  onChange: (c: ServiceColor) => void;
}) {
  return (
    <GlassSwatches
      aria-label={label}
      className="justify-self-start"
      value={value ? css(value) : ""}
      onValueChange={(v) => {
        const picked = CORES.find(([k]) => css(k) === v)?.[0];
        if (picked) onChange(picked);
      }}
      colors={CORES.map(([k, name]) => ({ value: css(k), label: name }))}
    />
  );
}
