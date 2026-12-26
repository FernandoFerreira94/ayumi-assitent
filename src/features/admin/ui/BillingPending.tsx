import { Icon } from "@/components/ui/Icon";
import { BotaoLink } from "@/components/ui/Botao";
import { AdminBlock, AdminBlockBody } from "./AdminBlock";

/**
 * Estado vazio honesto enquanto a cobrança não está no ar: diz o que vai aparecer aqui e não inventa número.
 * `what` completa a frase ("MRR, recebido, atraso e churn").
 */
export function BillingPending({ what, headingId = "billing-pending" }: { what: string; headingId?: string }) {
  return (
    <AdminBlock id={headingId} title="Cobrança ainda não está no ar" icon="wallet" tint="gray">
      <AdminBlockBody>
        <p className="text-sm font-semibold text-muted">
          {what} aparecem aqui quando o Mercado Pago for ligado. Até lá não mostramos número nenhum para não enganar.
        </p>
        <BotaoLink href="/admin/uso" className="btn-glass flex min-h-11 w-fit items-center gap-2 rounded-2xl px-4 text-sm font-bold">
          Ver o uso real dos estabelecimentos <Icon name="arrowRight" size={16} />
        </BotaoLink>
      </AdminBlockBody>
    </AdminBlock>
  );
}
