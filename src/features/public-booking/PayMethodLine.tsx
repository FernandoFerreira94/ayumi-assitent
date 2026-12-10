import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

/**
 * Mostra por onde o sinal ou o pagamento por link vai ser recebido: "Chave Pix" (o cliente paga na chave e manda o
 * comprovante) ou "Mercado Pago" (link de pagamento). Sem chave Pix cadastrada, avisa e leva a Pagamentos.
 * Pequeno e sem estado de propósito: dá para trocar por um indicador compartilhado.
 */
export function PayMethodLine({ method, pixConfigured }: { method: "mercadopago" | "pix_key"; pixConfigured: boolean }) {
  if (method === "pix_key" && !pixConfigured) {
    return (
      <p className="flex items-start gap-2 text-sm font-semibold text-muted" data-testid="pay-method">
        <Icon name="pix" size={18} />
        <span>
          Configure a chave Pix ou o Mercado Pago em{" "}
          <Link href="/pagamentos?aba=configurar" className="font-bold text-primary underline">
            Pagamentos
          </Link>
        </span>
      </p>
    );
  }
  const pix = method === "pix_key";
  return (
    <p className="flex items-center gap-2 text-sm font-semibold text-muted" data-testid="pay-method">
      <Icon name={pix ? "pix" : "wallet"} size={18} />
      <span>
        Recebe por: <b className="text-fg">{pix ? "Chave Pix" : "Mercado Pago"}</b>
      </span>
    </p>
  );
}
