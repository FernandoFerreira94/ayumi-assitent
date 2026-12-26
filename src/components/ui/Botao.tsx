"use client";

import Link from "next/link";
import {
  Children,
  Fragment,
  isValidElement,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ElementType,
  type ReactElement,
  type ReactNode,
} from "react";
import { avisoDesde } from "@/components/feedback/ultimo-aviso";
import { useGlass } from "@/features/glass/useGlass";
import { Icon } from "./Icon";
import { Reserva } from "./Reserva";
import { Vidro } from "./Vidro";

const GlassLayer = lazy(() => import("./vidro-motor").then((m) => ({ default: m.GlassLayer })));

/** Quanto tempo o visto fica no botão antes de a gota se soltar de novo. */
const VISTO_MS = 1400;
/** Recuo da esquerda (24) + a gota e o espaço até ela (1,625 × 48), como no Action Button da biblioteca. */
const GOTA_PX = 102;

type Filho = ReactElement<{ children?: ReactNode; className?: string }>;

/** Tira os `<>` de dentro: o botão que salva costuma trocar um grupo inteiro (roda e texto) de uma vez. */
const solta = (children: ReactNode): ReactNode[] =>
  Children.toArray(children).flatMap((c) =>
    isValidElement(c) && c.type === Fragment ? solta((c as Filho).props.children) : [c],
  );

const texto = (n: ReactNode): string =>
  typeof n === "string" || typeof n === "number"
    ? String(n)
    : Array.isArray(n)
      ? n.map(texto).join("")
      : isValidElement(n)
        ? texto((n as Filho).props.children)
        : "";

/** O ícone, o texto e se o botão está trabalhando, lidos do que a tela já escreve hoje: roda (`.spin`) ou texto com "…". */
export function lerBotao(children: ReactNode) {
  const partes = solta(children);
  const roda = (c: ReactNode) => isValidElement(c) && /\bspin\b/.test((c as Filho).props.className ?? "");
  // Desenho próprio da tela (um `<svg>` com nome) só conta na frente do texto
  const icone = partes.find(
    (c, i) =>
      isValidElement(c) &&
      !roda(c) &&
      (c.type === Icon ||
        c.type === "svg" ||
        (i === 0 && typeof c.type === "function" && !texto(c) && partes.length > 1)),
  );
  const rotulo = partes.filter((c) => c !== icone && !roda(c));
  return { icone, rotulo, ocupado: partes.some(roda) || /…\s*$/.test(texto(rotulo)) };
}

/** Do que a tela pede ao botão, só o que é lugar e largura: cor, altura, canto e letra são da peça. */
const LUGAR =
  /^(?:[a-z-]+:)*-?(?:m[trblxyse]?-|w-|max-w-|min-w-|flex-1$|flex-none$|shrink|grow|basis-|self-|justify-self-|col-|row-|order-|hidden$|absolute$|fixed$|sticky$|top-|right-|bottom-|left-|inset-|z-)/;
export const lugar = (className = "") =>
  className
    .split(/\s+/)
    .filter((c) => LUGAR.test(c))
    .join(" ");

/** Ao lado de um texto, na mesma linha: com a gota o botão tomaria quase metade dela e espremeria o texto. */
function apertaTexto(host: HTMLElement, largura: number) {
  const linha = host.parentElement;
  const vizinho = host.previousElementSibling;
  if (!linha || !vizinho || vizinho.matches("button, a, input, .botao-vidro")) return false;
  const css = getComputedStyle(linha);
  return (
    css.display.endsWith("flex") &&
    css.flexDirection === "row" &&
    css.flexWrap === "nowrap" &&
    largura > linha.clientWidth * 0.45
  );
}

type Props<C extends ElementType> = { como?: C; acao?: boolean; claro?: boolean } & Omit<
  ComponentProps<C>,
  "como" | "acao" | "claro"
>;

/**
 * Botão do app. Sem a chave do vidro é o `<button>` (ou `como`) de sempre, com as mesmas classes. Com a chave:
 * - `btn-tint` vira o Action Button da prancha 1: a gota do lado leva o ícone, junta e gira enquanto a tela trabalha, e
 *   mostra o visto se o app avisou que deu certo. Num lugar estreito a gota não cabe e o ícone fica dentro.
 * - `btn-glass` ganha o corpo de vidro claro.
 * - `claro` deixa esse corpo quase branco, como o grupo do topo.
 * - `acao` pede o Action Button para um botão principal que não usa a classe `btn-tint` no tema atual.
 * Em lista (um por linha) use o `<button>` comum: cada corpo de vidro é um desenho a mais.
 */
export function Botao<C extends ElementType = "button">({ como, acao = false, claro = false, ...props }: Props<C>) {
  const Tag = (como ?? "button") as ElementType;
  const p = props as ComponentProps<"button">;
  const glass = useGlass();
  if (!glass) return <Tag {...p} />;
  if (!acao && !/\bbtn-tint\b/.test(p.className ?? ""))
    return (
      <Tag {...p} data-glass-host="" className={`vidro-solto ${p.className ?? ""}`}>
        <Vidro claro={claro} />
        {p.children}
      </Tag>
    );
  return <BotaoAcao tag={Tag} {...p} />;
}

/** O mesmo para um atalho (`<Link>`): serve também em tela montada no servidor, que não pode passar `como`. */
export function BotaoLink(props: ComponentProps<typeof Link> & { acao?: boolean }) {
  return <Botao como={Link} {...props} />;
}

function BotaoAcao({ tag: Tag, children, className, ...rest }: { tag: ElementType } & ComponentProps<"button">) {
  const { icone, rotulo, ocupado } = lerBotao(children);
  const working = ocupado || rest["aria-busy"] === true;
  const [visto, setVisto] = useState(0);
  const [certo, setCerto] = useState(false);
  const desde = useRef(0);
  const [junto, setJunto] = useState(false);

  useEffect(() => {
    if (working) {
      desde.current = Date.now();
      return;
    }
    if (!desde.current) return;
    const deu = avisoDesde(desde.current) === "success";
    desde.current = 0;
    if (!deu) return;
    setVisto((n) => n + 1);
    setCerto(true);
    const id = setTimeout(() => setCerto(false), VISTO_MS);
    return () => clearTimeout(id);
  }, [working]);

  // A gota ocupa o fim do botão: se o texto numa linha só não couber no que sobra, ou faltar lugar ao lado, ela fica dentro
  const mede = useCallback((el: HTMLSpanElement | null) => {
    const host = el?.parentElement;
    if (!el || !host || typeof ResizeObserver === "undefined") return;
    const conta = () => {
      const largura = host.offsetWidth;
      el.style.whiteSpace = "nowrap";
      const linha = el.scrollWidth;
      el.style.whiteSpace = "";
      setJunto(largura + 1 < linha + GOTA_PX || apertaTexto(host, linha + GOTA_PX));
    };
    const ro = new ResizeObserver(conta);
    ro.observe(host);
    return () => ro.disconnect();
  }, []);

  const frase = texto(rotulo);
  const [primeira] = useState(frase);
  const estado = working ? "ocupado" : certo ? "certo" : "parado";
  const solto = !junto && estado === "parado";
  return (
    <Tag
      {...rest}
      aria-busy={working || undefined}
      data-glass-host=""
      data-glass-tempo="quick"
      data-estado={estado}
      data-junto={junto || undefined}
      className={`botao-vidro ${lugar(className)}`}
    >
      <Reserva fallback={null}>
        <GlassLayer
          material="tinted"
          pull={false}
          droplet={junto ? "none" : solto ? "apart" : "merged"}
          pulse={visto}
        />
      </Reserva>
      <span ref={mede} className="botao-rotulo">
        <span key={frase} className={frase === primeira ? undefined : "botao-texto"}>
          {rotulo}
        </span>
      </span>
      {junto && estado === "parado" && !icone ? null : (
        <span aria-hidden="true" {...(junto ? {} : { "data-glass-drop": "" })} className="botao-gota">
          <span key={estado}>
            {working ? (
              <span className="spin" />
            ) : certo ? (
              <Icon name="check" size={18} />
            ) : (
              (icone ?? <Icon name="arrowRight" size={18} />)
            )}
          </span>
        </span>
      )}
    </Tag>
  );
}
