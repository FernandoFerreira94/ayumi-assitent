"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Conferencia, type Efeito, type Linha } from "@/components/ui/Conferencia";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Quantidade } from "@/components/ui/Quantidade";
import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";
import { loadBookingOptions } from "@/features/appointments/actions";
import type { ClientOption } from "@/features/appointments/options";
import { useGlass } from "@/features/glass/useGlass";
import { normalizeName } from "@/features/services/catalog";
import { formatBRL } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { maskMoney, parseMoney } from "@/lib/money";
import { orOffline } from "@/lib/or-offline";
import { createSaleAction, previewSaleAction, saleDetailAction, sellOptionsAction, type SellData } from "../actions";
import type { SalePreview } from "../core";
import type { SaleDraft, SaleMethod } from "../rules";
import { Folha, TEXTO, TINTA } from "./Folha";
import type { SellPreset } from "./open";
import { SaleQrView } from "./SaleQrView";

type Forma = "qr" | "dinheiro" | "cartao" | "pix";
type Parte = "tudo" | "prod" | "serv";
type Resto = { parte: "prod" | "serv"; valor: number; nome: string };

const FORMA: Record<Forma, { nome: string; icon: IconName }> = {
  qr: { nome: "QR Code", icon: "pix" },
  dinheiro: { nome: "Dinheiro", icon: "coins" },
  cartao: { nome: "Cartão", icon: "card" },
  pix: { nome: "Pix", icon: "pix" },
};
const TOP = 6;

const H = ({ children }: { children: ReactNode }) => <h3 className="pb-2 pt-3 text-[15px] font-bold">{children}</h3>;
const linhaItem = "flex min-h-[62px] items-center gap-3 rounded-[1.25rem] bg-soft px-3.5 py-2 text-left text-base";
const escolha = `${linhaItem} w-full border-2 border-transparent aria-checked:border-primary aria-checked:bg-surface`;
const forma =
  "grid min-h-[72px] content-center justify-items-center gap-1 rounded-[1.25rem] border-2 border-transparent bg-soft px-1 text-[15px] font-bold aria-checked:border-primary aria-checked:bg-surface aria-checked:text-primary-text";
const chip = "btn-glass inline-flex min-h-11 items-center gap-1 rounded-full px-4 text-base font-bold";

/** Folha "Vender ou cobrar": uma tela só; o resumo (do servidor) vem antes de qualquer gravação. */
export function SellSheet({ open, initial, onClose }: { open: boolean; initial: SellPreset; onClose: () => void }) {
  const glass = useGlass();
  const [data, setData] = useState<SellData | null>(null);
  const [erro, setErro] = useState<ErrorCode | null>(null);
  const [step, setStep] = useState<"form" | "qr" | "paid">(initial.saleId ? "qr" : "form");
  const [saleId, setSaleId] = useState<string | null>(initial.saleId ?? null);
  // Muda só depois de uma venda concluída: repetir o envio nunca cria duas vendas
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [appointmentId, setAppointmentId] = useState<string | null>(null);
  const [trocando, setTrocando] = useState(false);
  const [items, setItems] = useState<{ id: string; qty: number }[]>([]);
  const [todos, setTodos] = useState(false);
  const [busca, setBusca] = useState("");
  const [parte, setParte] = useState<Parte>("tudo");
  const [como, setComo] = useState<Forma>("qr");
  const [mais, setMais] = useState(false);
  const [clients, setClients] = useState<ClientOption[] | null>(null);
  const [cliente, setCliente] = useState<ClientOption | null>(null);
  const [nomeCliente, setNomeCliente] = useState("");
  const [desconto, setDesconto] = useState("");
  const [conf, setConf] = useState<{ draft: SaleDraft; preview: SalePreview; aviso?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [stockLines, setStockLines] = useState<SalePreview["lines"]>([]);
  const [resto, setResto] = useState<Resto | null>(null);

  const fetchOptions = () => orOffline(sellOptionsAction(initial.appointmentId));
  function apply(res: Awaited<ReturnType<typeof fetchOptions>>, first: boolean) {
    if (!res.ok) return setErro(res.code);
    setData(res.data);
    if (!first) return;
    const now = res.data.today.filter((a) => a.now);
    setAppointmentId(initial.appointmentId ?? (initial.pickNow && now.length === 1 ? now[0].id : null));
    if (initial.productId && res.data.products.some((p) => p.id === initial.productId))
      setItems([{ id: initial.productId, qty: 1 }]);
    if (res.data.qr === "none") setComo("dinheiro");
  }
  const load = async (first: boolean) => apply(await fetchOptions(), first);
  useEffect(() => {
    void fetchOptions().then((res) => apply(res, true));
    // Uma vez por abertura: a folha é remontada a cada vez
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const byId = useMemo(() => new Map((data?.products ?? []).map((p) => [p.id, p])), [data]);
  const ranked = useMemo(
    () => [...(data?.products ?? [])].sort((a, b) => b.sold - a.sold || a.name.localeCompare(b.name, "pt-BR")),
    [data],
  );
  const appt = data?.today.find((a) => a.id === appointmentId) ?? null;
  const due = appt?.dueCents ?? 0;
  const cobravel = !!due && !appt?.rent;
  const chosen: Parte = cobravel && items.length ? parte : "tudo";
  const cesta = items.reduce((t, i) => t + (byId.get(i.id)?.priceCents ?? 0) * i.qty, 0);
  const sent = chosen === "serv" ? [] : items;
  const sentCents = chosen === "serv" ? 0 : cesta;
  const off = sent.length ? Math.min(parseMoney(desconto) ?? 0, sentCents) : 0;
  const service = cobravel && chosen !== "prod" ? due : 0;
  const total = sentCents - off + service;
  const method: SaleMethod = como === "qr" ? (data?.qr === "mp" ? "qr_mp" : "pix_key") : como;
  const semChave = como === "qr" && data?.qr === "none";
  const primeiro = (appt?.client ?? "").split(" ")[0];

  function draft(expected: number): SaleDraft {
    return {
      requestKey,
      items: sent.map((i) => ({ productId: i.id, qty: i.qty })),
      discountCents: off,
      clientId: appt ? null : (cliente?.id ?? null),
      appointmentId: appt?.id ?? null,
      chargeService: service > 0,
      method,
      expectedTotalCents: expected,
    };
  }

  async function conferir(aviso?: string, d = draft(total)) {
    setBusy(true);
    const res = await orOffline(previewSaleAction(d));
    setBusy(false);
    if (!res.ok) return notify.error(res.code);
    // O preço mudou desde que a folha abriu: vale o do servidor, com aviso
    const changed = res.data.totalCents !== d.expectedTotalCents;
    if (changed) void load(false);
    setConf({
      draft: { ...d, expectedTotalCents: res.data.totalCents },
      preview: res.data,
      aviso: aviso ?? (changed ? "O valor mudou. Confira o total." : undefined),
    });
  }

  async function confirmar() {
    if (!conf) return;
    setBusy(true);
    const res = await orOffline(createSaleAction(conf.draft));
    if (!res.ok) {
      setBusy(false);
      if (res.code === "SALE_CHANGED") {
        await load(false);
        return conferir("O valor mudou. Confira o total.");
      }
      // Já há um QR aberto para este atendimento: é ele que se mostra
      if (res.code === "SALE_OPEN" && res.field) {
        setConf(null);
        setSaleId(res.field);
        return setStep("qr");
      }
      return notify.error(res.code);
    }
    setStockLines(conf.preview.lines);
    setResto(
      chosen === "prod" && cobravel
        ? { parte: "serv", valor: due, nome: `do atendimento de ${primeiro}` }
        : chosen === "serv" && items.length
          ? { parte: "prod", valor: cesta, nome: "dos produtos" }
          : null,
    );
    setBusy(false);
    setConf(null);
    setSaleId(res.data.saleId);
    if (res.data.status === "paid") notify.success("Venda registrada");
    setStep(res.data.status === "paid" ? "paid" : "qr");
  }

  /** "Cobrar o resto agora": outra venda, que também passa pelo resumo. */
  async function cobrarResto() {
    if (!resto) return;
    const serv = resto.parte === "serv";
    const key = crypto.randomUUID();
    const d: SaleDraft = {
      ...draft(resto.valor),
      requestKey: key,
      items: serv ? [] : items.map((i) => ({ productId: i.id, qty: i.qty })),
      discountCents: 0,
      chargeService: serv,
    };
    if (serv) setItems([]);
    setParte("tudo");
    setDesconto("");
    setResto(null);
    setRequestKey(key);
    setSaleId(null);
    setStep("form");
    await load(false);
    await conferir(undefined, d);
  }

  async function abrirMais() {
    setMais(true);
    if (clients || appt) return;
    const res = await orOffline(loadBookingOptions());
    if (res.ok) setClients(res.data.clients);
    else notify.error(res.code);
  }

  const setQty = (id: string, qty: number) =>
    setItems((l) => l.flatMap((i) => (i.id !== id ? [i] : qty > 0 ? [{ id, qty: Math.min(qty, 999) }] : [])));
  const add = (id: string) => setItems((l) => (l.some((i) => i.id === id) ? l : [...l, { id, qty: 1 }]));
  const q = normalizeName(busca);
  const sugestoes = (todos ? ranked.filter((p) => !q || normalizeName(p.name).includes(q)) : ranked.slice(0, TOP)).filter(
    (p) => !items.some((i) => i.id === p.id),
  );

  if (step === "qr" && saleId)
    return (
      <Folha open={open} onClose={onClose} titulo="Mostre ao cliente" sub="A venda só vale quando o Pix cair">
        <SaleQrView
          key={saleId}
          saleId={saleId}
          onPaid={() => setStep("paid")}
          onGone={onClose}
          onReplaced={(id) => setSaleId(id)}
        />
      </Folha>
    );
  if (step === "paid" && saleId)
    return (
      <Folha open={open} onClose={onClose} titulo={como === "qr" || initial.saleId ? "Pagamento recebido" : "Pagamento registrado"} sub="Tudo certo">
        <Feito saleId={saleId} stockLines={stockLines} resto={resto} onResto={() => void cobrarResto()} onClose={onClose} />
      </Folha>
    );

  const linhas: Linha[] = conf
    ? [
        ...(conf.preview.lines.length ? [{ label: "Produtos", value: formatBRL(conf.preview.productsCents) }] : []),
        ...(conf.preview.discountCents ? [{ label: "Desconto", value: `− ${formatBRL(conf.preview.discountCents)}` }] : []),
        appt
          ? { label: "Atendimento", value: `${appt.client}, ${appt.day ?? "hoje"} às ${appt.time}` }
          : { label: "Cliente", value: conf.preview.client ?? "Venda avulsa" },
        ...(conf.preview.serviceCents
          ? [{ label: "Falta do atendimento", value: formatBRL(conf.preview.serviceCents) }]
          : []),
        ...(chosen === "prod" && cobravel ? [{ label: "Fica para depois", value: `${appt!.service}, ${formatBRL(due)}` }] : []),
        ...(chosen === "serv" && items.length ? [{ label: "Fica para depois", value: `Produtos, ${formatBRL(cesta)}` }] : []),
        { label: "Total", value: formatBRL(conf.preview.totalCents) },
        { label: como === "qr" ? "Cobrar por" : "Já recebido em", value: como === "qr" ? "QR Code Pix" : FORMA[como].nome },
      ]
    : [];
  const efeitos: Efeito[] = !conf
    ? []
    : como === "qr"
      ? [
          {
            tom: "info",
            texto: `Aparece um QR Code de ${formatBRL(conf.preview.totalCents)} para o cliente pagar. ${
              data?.qr === "pix_key" ? "O dinheiro vai direto para a sua chave Pix." : "Vale 30 minutos."
            }`,
          },
          {
            tom: "wait",
            texto: `Nada muda agora. ${conf.preview.lines.length ? "O estoque baixa e a venda entra no Financeiro só quando " : "O atendimento só fica pago quando "}${
              data?.qr === "pix_key" ? "você tocar em “Já caiu na conta”." : "o Pix cair."
            }`,
          },
          ...(conf.preview.openLink
            ? [{ tom: "wait" as const, texto: "O link de pagamento aberto deste atendimento deixa de valer." }]
            : []),
        ]
      : [
          ...(conf.preview.lines.length
            ? [
                {
                  tom: "info" as const,
                  texto: `O estoque baixa agora. ${conf.preview.lines.map((l) => `${l.name}: de ${l.stockNow} para ${l.stockAfter} un.`).join(" ")}`,
                },
                {
                  tom: "ok" as const,
                  texto: `${formatBRL(conf.preview.productsCents - conf.preview.discountCents)} entram em vendas de produtos no Financeiro.`,
                },
              ]
            : []),
          ...(conf.preview.serviceCents
            ? [{ tom: "ok" as const, texto: `${formatBRL(conf.preview.serviceCents)} quitam o atendimento de ${primeiro}.` }]
            : []),
          ...(conf.preview.openLink
            ? [{ tom: "wait" as const, texto: "O link de pagamento aberto deste atendimento deixa de valer." }]
            : []),
        ];

  const horarios = data ? data.today.filter((a) => trocando || a.id === appointmentId) : [];
  return (
    <>
      <Folha
        open={open}
        onClose={onClose}
        titulo="Vender ou cobrar"
        sub="Você confere tudo antes de valer"
        pe={
          data ? (
            <>
              <div className="flex items-baseline justify-between gap-3 pb-2.5">
                <span className="text-base font-bold text-muted">Total</span>
                <span className="text-3xl font-bold tabular-nums text-primary-text" data-total>
                  {formatBRL(total)}
                </span>
              </div>
              <Botao type="button" disabled={!total || semChave || busy} onClick={() => void conferir()} className={TINTA}>
                {busy && !conf ? "Conferindo…" : "Conferir"}
              </Botao>
            </>
          ) : null
        }
      >
        {erro ? (
          <div className="grid gap-3 pb-3">
            <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-base font-semibold text-fail">
              {messageFor(erro)}
            </p>
            <Botao type="button" onClick={() => {
                setErro(null);
                void load(!data);
              }} className={TINTA}>
              Tentar de novo
            </Botao>
          </div>
        ) : !data ? (
          <LoadingRegion label="Abrindo a venda">
            <div className="grid gap-2 pb-3">
              <Skeleton className="h-16 rounded-[1.25rem]" />
              <Skeleton className="h-16 rounded-[1.25rem]" />
              <Skeleton className="h-20 rounded-[1.25rem]" />
            </div>
          </LoadingRegion>
        ) : (
          <div className="pb-3">
            {data.open.map((o) => (
              <button
                key={o.saleId}
                type="button"
                onClick={() => {
                  setSaleId(o.saleId);
                  setStep("qr");
                }}
                className="mb-2 flex min-h-14 w-full items-center gap-3 rounded-[1.25rem] bg-wait-bg px-4 py-2 text-left text-wait"
              >
                <span className="spin" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <b className="block">QR Code de {formatBRL(o.totalCents)} aguardando</b>
                  <span className="block truncate text-sm font-semibold">{o.summary}. Toque para mostrar de novo</span>
                </span>
              </button>
            ))}

            <div className="flex items-center justify-between">
              <H>De quem</H>
              {!trocando && data.today.length ? (
                <button type="button" className={TEXTO} onClick={() => setTrocando(true)}>
                  Trocar
                </button>
              ) : null}
            </div>
            <div className="grid gap-2" role="radiogroup" aria-label="De quem">
              {horarios.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={appointmentId === a.id}
                  className={escolha}
                  onClick={() => {
                    setAppointmentId(a.id);
                    setTrocando(false);
                    setParte("tudo");
                  }}
                >
                  <b className="tabular-nums text-primary-text">{a.time}</b>
                  <span className="min-w-0 flex-1">
                    <b className="block truncate">{a.client}</b>
                    <span className="block truncate text-sm font-semibold text-muted">
                      {a.day ? `${a.day} · ` : ""}
                      {a.service}
                      {a.now ? " · agora" : ""}
                    </span>
                  </span>
                  <b className={`shrink-0 text-sm tabular-nums ${a.dueCents ? "text-wait" : "text-ok"}`}>
                    {a.dueCents ? `Falta ${formatBRL(a.dueCents)}` : "Pago"}
                  </b>
                </button>
              ))}
              {trocando || !appt ? (
                <button
                  type="button"
                  role="radio"
                  aria-checked={!appt}
                  className={escolha}
                  onClick={() => {
                    setAppointmentId(null);
                    setTrocando(false);
                  }}
                >
                  <Icon name="user" size={20} />
                  <b className="flex-1">{cliente ? cliente.label : "Venda avulsa"}</b>
                </button>
              ) : null}
            </div>
            {appt?.rent && due ? (
              <p className="px-1 pt-2 text-sm font-semibold text-muted">
                O serviço é recebido por quem aluga a cadeira. Aqui entram só os produtos.
              </p>
            ) : null}

            <H>Produtos</H>
            {items.length ? (
              <ul className="grid gap-2 pb-2">
                {items.map((i) => {
                  const p = byId.get(i.id);
                  if (!p) return null;
                  const menos = { label: `Menos um: ${p.name}`, disabled: false, onClick: () => setQty(i.id, i.qty - 1) };
                  const maisUm = { label: `Mais um: ${p.name}`, disabled: i.qty >= 999, onClick: () => setQty(i.id, i.qty + 1) };
                  return (
                    <li key={i.id} className={linhaItem}>
                      <span className="min-w-0 flex-1">
                        <b className="block truncate">{p.name}</b>
                        <span className="block text-sm font-semibold text-muted">
                          {formatBRL(p.priceCents)} cada · tem {p.stock}
                        </span>
                      </span>
                      {glass ? (
                        <Quantidade className="is-curta" texto={String(i.qty)} menos={menos} mais={maisUm}>
                          {i.qty}
                        </Quantidade>
                      ) : (
                        <div className="flex shrink-0 items-center gap-1">
                          <button type="button" aria-label={menos.label} onClick={menos.onClick} className="btn-glass grid size-11 place-items-center rounded-full">
                            <Icon name="minus" size={18} />
                          </button>
                          <b className="min-w-8 text-center text-lg tabular-nums">{i.qty}</b>
                          <button type="button" aria-label={maisUm.label} disabled={maisUm.disabled} onClick={maisUm.onClick} className="btn-glass grid size-11 place-items-center rounded-full">
                            <Icon name="plus" size={18} />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {todos ? (
              <input
                type="search"
                aria-label="Buscar produto"
                placeholder="Buscar produto"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="mb-2 min-h-13 w-full rounded-2xl border px-4 text-base font-semibold"
              />
            ) : null}
            <div className="flex flex-wrap gap-2">
              {sugestoes.map((p) => (
                <button key={p.id} type="button" className={chip} onClick={() => add(p.id)}>
                  <Icon name="plus" size={16} />
                  {p.name}
                </button>
              ))}
              {!todos && ranked.length > TOP ? (
                <button type="button" className={TEXTO} onClick={() => setTodos(true)}>
                  Ver todos
                </button>
              ) : null}
              {!ranked.length ? (
                <p className="text-sm font-semibold text-muted">Nenhum produto de revenda cadastrado.</p>
              ) : null}
            </div>

            {cobravel && items.length ? (
              <>
                <H>O que cobrar agora</H>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="O que cobrar agora">
                  {(
                    [
                      ["tudo", "Tudo junto", due + cesta],
                      ["prod", "Só produtos", cesta],
                      ["serv", "Só serviço", due],
                    ] as const
                  ).map(([id, nome, v]) => (
                    <button key={id} type="button" role="radio" aria-checked={chosen === id} className={forma} onClick={() => setParte(id)}>
                      <span className="text-[13px] text-muted">{nome}</span>
                      <b className="max-w-full text-base tabular-nums">{formatBRL(v)}</b>
                    </button>
                  ))}
                </div>
              </>
            ) : null}

            <H>Como</H>
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Como">
              {(Object.keys(FORMA) as Forma[]).map((f) => (
                <button key={f} type="button" role="radio" aria-checked={como === f} className={forma} onClick={() => setComo(f)}>
                  <Icon name={FORMA[f].icon} size={22} />
                  {FORMA[f].nome}
                </button>
              ))}
            </div>
            <p className="px-1 pt-2 text-sm font-semibold text-muted">
              {como !== "qr" ? (
                "Você já recebeu. O Bubbly só registra."
              ) : semChave ? (
                <>
                  Cadastre a sua chave Pix para gerar o QR Code.{" "}
                  <Link href="/ajustes/pagamentos" onClick={onClose} className="font-bold text-primary-text underline">
                    Cadastrar chave
                  </Link>
                </>
              ) : data.qr === "pix_key" ? (
                "Mostra o QR da sua chave Pix. Você confirma quando cair."
              ) : (
                "Mostra o QR Code. O Bubbly confirma sozinho quando cair."
              )}
            </p>

            {!mais ? (
              <button type="button" className={`${TEXTO} -ml-3 mt-1`} aria-expanded={false} onClick={() => void abrirMais()}>
                Mais opções
              </button>
            ) : (
              <div className="grid gap-3 pt-3">
                <label className="grid gap-1 text-sm font-bold">
                  Desconto nos produtos (R$)
                  <input
                    inputMode="numeric"
                    value={desconto}
                    onChange={(e) => setDesconto(maskMoney(e.target.value))}
                    placeholder="0,00"
                    autoComplete="off"
                    className="min-h-13 w-full rounded-2xl border px-4 text-base font-semibold"
                  />
                </label>
                {!appt ? (
                  <div className="grid gap-2">
                    <label className="grid gap-1 text-sm font-bold">
                      Cliente (opcional)
                      <input
                        type="search"
                        value={nomeCliente}
                        onChange={(e) => {
                          setNomeCliente(e.target.value);
                          setCliente(null);
                        }}
                        placeholder="Nome do cliente"
                        autoComplete="off"
                        className="min-h-13 w-full rounded-2xl border px-4 text-base font-semibold"
                      />
                    </label>
                    {cliente ? (
                      <p className="text-sm font-semibold text-ok">Venda para {cliente.label}</p>
                    ) : nomeCliente.length >= 2 ? (
                      <div className="flex flex-wrap gap-2">
                        {(clients ?? [])
                          .filter((c) => normalizeName(c.label).includes(normalizeName(nomeCliente)))
                          .slice(0, 6)
                          .map((c) => (
                            <button key={c.id} type="button" className={chip} onClick={() => setCliente(c)}>
                              {c.label}
                            </button>
                          ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        )}
      </Folha>
      <Conferencia
        nested={false}
        open={!!conf}
        titulo={como === "qr" ? "Cobrar por QR Code?" : "Registrar esta venda?"}
        versao={`${como}|${conf?.preview.totalCents}`}
        aviso={conf?.aviso}
        linhas={linhas}
        itens={conf?.preview.lines.map((l) => ({
          id: l.productId,
          titulo: l.name,
          detalhe: `${l.qty} × ${formatBRL(l.unitCents)}`,
          valor: formatBRL(l.qty * l.unitCents),
        }))}
        efeitos={efeitos}
        confirmar={
          conf
            ? como === "qr"
              ? `Gerar QR Code de ${formatBRL(conf.preview.totalCents)}`
              : `Registrar venda de ${formatBRL(conf.preview.totalCents)}`
            : ""
        }
        ocupado={busy}
        ocupadoLabel={como === "qr" ? "Gerando…" : "Registrando…"}
        onConfirm={() => void confirmar()}
        onBack={() => setConf(null)}
      />
    </>
  );
}

/** O que mudou depois de pago, lido do servidor, e o que ainda falta cobrar. */
function Feito({
  saleId,
  stockLines,
  resto,
  onResto,
  onClose,
}: {
  saleId: string;
  stockLines: SalePreview["lines"];
  resto: Resto | null;
  onResto: () => void;
  onClose: () => void;
}) {
  const [d, setD] = useState<Extract<Awaited<ReturnType<typeof saleDetailAction>>, { ok: true }>["data"] | null>(null);
  useEffect(() => {
    void orOffline(saleDetailAction(saleId)).then((r) => r.ok && setD(r.data));
  }, [saleId]);
  if (!d)
    return (
      <LoadingRegion label="Carregando a venda">
        <div className="grid justify-items-center gap-3 pb-3">
          <Skeleton className="size-20 rounded-full" />
          <Skeleton className="h-10 w-40 rounded-full" />
        </div>
      </LoadingRegion>
    );
  const feito = "flex items-center gap-3 rounded-[1.1rem] bg-soft px-4 py-3 font-semibold";
  return (
    <div className="grid justify-items-center gap-3.5 pb-3 text-center">
      <span className="grid size-20 place-items-center rounded-full bg-[#34c759] text-white">
        <Icon name="check" size={40} />
      </span>
      <p className="text-4xl font-bold tabular-nums text-ok">{formatBRL(d.totalCents)}</p>
      <ul className="grid w-full gap-2 text-left">
        {d.items.length ? (
          <>
            <li className={feito}>
              <Icon name="box" size={20} />
              <span>
                {stockLines.length
                  ? stockLines.map((l) => `${l.name}: agora ${l.stockAfter} un.`).join(" ")
                  : `${d.summary} saiu do estoque`}
              </span>
            </li>
            <li className={feito}>
              <Icon name="coins" size={20} />
              <span>{formatBRL(d.productsCents - d.discountCents)} em vendas de produtos</span>
            </li>
          </>
        ) : null}
        {d.serviceCents ? (
          <li className={feito}>
            <Icon name="calendar" size={20} />
            <span>
              Atendimento de {(d.client ?? "").split(" ")[0]} quitado, {formatBRL(d.serviceCents)}
            </span>
          </li>
        ) : null}
      </ul>
      {resto ? (
        <>
          <p className="w-full rounded-2xl bg-wait-bg px-4 py-3 text-base font-bold text-wait">
            Ainda falta {formatBRL(resto.valor)} {resto.nome}
          </p>
          <Botao type="button" onClick={onResto} className={TINTA}>
            Cobrar {formatBRL(resto.valor)} agora
          </Botao>
          <button type="button" className={TEXTO} onClick={onClose}>
            Deixar para depois
          </button>
        </>
      ) : (
        <Botao type="button" onClick={onClose} className={TINTA}>
          Pronto
        </Botao>
      )}
    </div>
  );
}
