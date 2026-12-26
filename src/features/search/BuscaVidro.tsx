"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "@/components/ui/vidro-motor";
import { GlassSearch, type GlassSearchItem, type GlassSearchLayer } from "@/components/liquid-glass/glass-search";
import { BotaoLink } from "@/components/ui/Botao";
import { Mascot } from "@/components/brand/Mascot";
import { SHEET_SCROLL } from "@/components/ui/AdaptiveSheet";
import { CLEAR } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import { searchDataAction } from "./actions";
import { CATALOG, type SearchItem } from "./catalog";
import type { Found, FoundData } from "./data-core";
import { nearMiss, searchCatalog } from "./match";
import { pushRecent } from "./recent";

const MAX_QUERY = 200;
/** Espera a pessoa parar de digitar antes de ir ao servidor. */
const DEBOUNCE_MS = 200;
/** Quanto as telas, que já estão no aparelho, esperam pela resposta do servidor. */
const TOGETHER_MS = 3000;
/** Os filtros saem do campo logo que ele fica vazio, em foco (na prancha, 400 ms). */
const LAYERS_AFTER_MS = 400;

const screenRow = (i: SearchItem): GlassSearchItem => ({
  value: i.id,
  label: i.title,
  description: i.path,
  icon: <Icon name={i.icon} size={20} />,
});
const foundRow = (f: Found): GlassSearchItem => ({ value: f.id, label: f.title, description: f.subtitle });

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((done, stop) => {
    const t = setTimeout(done, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      stop(new DOMException("aborted", "AbortError"));
    });
  });

/** Uma ida ao servidor por texto: Clientes e Serviços perguntam ao mesmo tempo e dividem a mesma resposta. */
function useData() {
  const last = useRef<{ query: string; result: Promise<FoundData> } | null>(null);
  const [failed, setFailed] = useState(false);
  const ask = async (query: string, signal: AbortSignal) => {
    if (query) await wait(DEBOUNCE_MS, signal);
    if (last.current?.query !== query) {
      last.current = {
        query,
        result: searchDataAction(query).then((r) => {
          if (!r.ok) throw new Error(r.code);
          return r.data;
        }),
      };
    }
    try {
      const data = await last.current.result;
      if (!signal.aborted) setFailed(false);
      return data;
    } catch (e) {
      last.current = null;
      if (!signal.aborted) setFailed(true);
      throw e;
    }
  };
  return { ask, failed };
}

/**
 * Lupa em vidro (prancha 13): um campo que acha clientes, serviços e telas. Vazio e em foco, os três filtros saem dele;
 * com texto, ele cresce e mostra os resultados. Embaixo do campo vazio fica o que a lupa sempre mostrou (`children`).
 */
export function BuscaVidro({
  onClose,
  closeButton,
  children,
}: {
  onClose: () => void;
  closeButton: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [layer, setLayer] = useState<string | null>(null);
  const { ask, failed } = useData();
  const found = useRef(new Map<string, string>());

  useEffect(() => root.current?.querySelector<HTMLInputElement>("input")?.focus(), []);

  const layers = useMemo<GlassSearchLayer[]>(() => {
    const rows = (list: Found[]) => {
      for (const f of list) found.current.set(f.id, f.href);
      return list.map(foundRow);
    };
    return [
      {
        value: "clientes",
        label: "Clientes",
        icon: <Icon name="user" size={20} />,
        search: async (q, signal) => rows((await ask(q.trim(), signal)).clients),
      },
      {
        value: "servicos",
        label: "Serviços",
        icon: <Icon name="scissors" size={20} />,
        search: async (q, signal) => rows((await ask(q.trim(), signal)).services),
      },
      {
        value: "telas",
        label: "Telas",
        icon: <Icon name="compass" size={20} />,
        // Já vem escolhido e na ordem certa: sinônimo ("zap") a biblioteca não conhece
        search: async (q, signal) => {
          // Chega junto com clientes e serviços: sozinha, a primeira tela ficaria marcada para o Enter no meio da lista
          await Promise.race([ask(q.trim(), signal).catch(() => null), wait(TOGETHER_MS, signal)]);
          return (q.trim() ? searchCatalog(q).map((h) => h.item) : CATALOG).map(screenRow);
        },
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a biblioteca chama a versão mais nova por conta própria
  }, []);

  const openScreen = (id: string) => {
    onClose();
    pushRecent(id);
    const target = CATALOG.find((i) => i.id === id)!.target;
    if ("action" in target) openNewAppointment();
    else router.push(target.href);
  };
  const open = (item: GlassSearchItem, from: GlassSearchLayer) => {
    if (from.value === "telas") return openScreen(item.value);
    onClose();
    router.push(found.current.get(item.value) ?? `/${from.value}`);
  };

  const typed = query.trim();
  const near = typed ? nearMiss(query) : null;
  return (
    <div ref={root} className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Buscar no Bubbly</h2>
        {closeButton}
      </div>
      {failed ? (
        // Acima do campo: com alguma tela achada, a lista não diria que faltaram os clientes
        <p role="status" className="px-1 text-sm font-semibold text-muted">
          Não deu para procurar clientes e serviços. Confira a internet e escreva de novo.
        </p>
      ) : null}
      <GlassSearch
        layers={layers}
        label="Buscar no Bubbly"
        placeholder="Buscar"
        layersAfter={LAYERS_AFTER_MS}
        limit={20}
        optics={CLEAR}
        onAction={open}
        onQueryChange={(q) => setQuery(q.slice(0, MAX_QUERY))}
        onLayerChange={setLayer}
        className="busca-vidro w-full! shrink-0"
        empty={
          <span className="grid justify-items-center gap-3">
            <span className="busca-arte">
              <Mascot mood="thinking" size={64} season={null} />
            </span>
            {typed ? (
              <>
                <b className="text-base">{failed ? "Nenhuma tela" : "Nada"} com &ldquo;{typed}&rdquo;</b>
                <span className="font-semibold text-muted">Falta alguma coisa no app? A equipe recebe o pedido.</span>
                <BotaoLink
                  href={`/ajustes/suporte?texto=${encodeURIComponent(typed)}`}
                  onClick={onClose}
                  className="btn-tint inline-flex min-h-12 items-center justify-center rounded-full px-6 text-base font-bold"
                >
                  Pedir ao suporte
                </BotaoLink>
                {near ? (
                  <button
                    type="button"
                    onClick={() => openScreen(near.item.id)}
                    className="min-h-11 px-3 text-sm font-bold text-primary-text"
                  >
                    Talvez seja {near.item.title}
                  </button>
                ) : null}
              </>
            ) : (
              <b className="text-base">Nada por aqui ainda</b>
            )}
          </span>
        }
      />
      {/* Com texto ou filtro, os resultados abertos no campo ocupam o lugar */}
      {query || layer ? null : <div className={`${SHEET_SCROLL} grid content-start gap-3 !px-0`}>{children}</div>}
    </div>
  );
}
