"use client";

// Campo da meta em vidro. Só a conta com a chave baixa este arquivo (React.lazy em quem usa).
import { Field, FieldLabel } from "@ui-sdk/react/field";
import "@/components/ui/vidro-motor";
import { GlassInput } from "@/components/liquid-glass/glass-input";
import { maskMoney } from "@/lib/money";

// Mesmo contorno e sombra leve dos outros painéis (GlassFill): a sombra do kit escurecia o botão de baixo
const OPTICS = { shadow: 0.35, shadowSoftness: 1, shadowOffset: 1, outlineColor: "#8b78e6", outlineAlpha: 0.75, outlineWidth: 1 };

export function GoalInput({ value, onChange, invalid }: { value: string; onChange: (v: string) => void; invalid: boolean }) {
  return (
    // Inválido: o campo treme de leve; o texto do erro fica embaixo, com quem usa
    <Field name="goal" invalid={invalid} className="campo-nu grid gap-1 text-sm font-bold">
      <FieldLabel>Meta</FieldLabel>
      <GlassInput
        size="lg"
        start="R$"
        value={value}
        onValueChange={(v) => onChange(maskMoney(v))}
        inputMode="numeric"
        placeholder="0,00"
        autoComplete="off"
        clearLabel="Limpar meta"
        optics={OPTICS}
        className="w-full"
      />
    </Field>
  );
}
