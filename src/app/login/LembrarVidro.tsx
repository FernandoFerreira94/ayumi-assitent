"use client";

// Caixa de marcar em vidro. Só quem usa o vidro baixa este arquivo (React.lazy em LoginForm).
import { useTranslations } from "next-intl";
import "@/components/ui/vidro-motor";
import { Checkbox } from "@/components/liquid-glass/controls/Checkbox";

/** O kit pinta em canvas e não lê variável de CSS: a cor da marca vai em número. */
const ROXO = "#6d4aff";

export function LembrarVidro({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  const t = useTranslations("login");
  return (
    <div className="lembrar-vidro flex min-h-11 items-center pl-1.5">
      <Checkbox name="remember" checked={checked} onChange={onChange} label={t("lembrar")} color={ROXO} />
    </div>
  );
}
