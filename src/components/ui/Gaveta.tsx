"use client";

import {
  Component,
  createContext,
  useContext,
  useImperativeHandle,
  useRef,
  type ComponentProps,
  type ReactNode,
  type Ref,
} from "react";
import { Drawer as Vaul } from "vaul";
import { useGlass } from "@/features/glass/useGlass";
import { useDespedida } from "./despedida";

/** Se a folha está aberta, para quem a abre por fora (`open`). */
const Aberta = createContext(true);

/** Enquanto a folha fecha, fica o último conteúdo de quando estava aberta. */
class Congela extends Component<{ vivo: boolean; children: ReactNode }> {
  shouldComponentUpdate(next: { vivo: boolean }) {
    return next.vivo;
  }
  render() {
    return this.props.children;
  }
}

/** A ref que o vaul manda (é ela que espera a animação acabar) mais a nossa. */
function useDuasRefs(deFora: Ref<HTMLDivElement> | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  useImperativeHandle(deFora, () => ref.current!, []);
  return ref;
}

const fechada = (el: HTMLElement) => el.dataset.state === "closed";

/**
 * Tocar num botão enquanto a folha ainda entra não é puxar para fechar: o vaul lê a posição do meio da animação e a
 * fecharia (no painel lateral ele não tem essa espera). Decidido a cada toque, e só pela animação de entrada.
 */
function seguraEntrada(el: HTMLElement | null) {
  const entrando = el?.getAnimations?.().some((a) => (a as CSSAnimation).animationName?.startsWith("slideFrom"));
  el?.toggleAttribute("data-vaul-no-drag", !!entrando);
}

function Root(props: ComponentProps<typeof Vaul.Root>) {
  return (
    <Aberta value={props.open ?? true}>
      <Vaul.Root {...props} />
    </Aberta>
  );
}

function NestedRoot(props: ComponentProps<typeof Vaul.NestedRoot>) {
  return (
    <Aberta value={props.open ?? true}>
      <Vaul.NestedRoot {...props} />
    </Aberta>
  );
}

function Content({ children, ref: deFora, onPointerDown, ...props }: ComponentProps<typeof Vaul.Content>) {
  const ref = useDuasRefs(deFora);
  const aberta = useContext(Aberta);
  const glass = useGlass();
  useDespedida(ref, fechada);
  return (
    <Vaul.Content
      {...props}
      ref={ref}
      onPointerDown={(e) => {
        seguraEntrada(ref.current);
        onPointerDown?.(e);
      }}
    >
      <Congela vivo={aberta || !glass}>{children}</Congela>
    </Vaul.Content>
  );
}

function Overlay({ ref: deFora, ...props }: ComponentProps<typeof Vaul.Overlay>) {
  const ref = useDuasRefs(deFora);
  useDespedida(ref, fechada);
  return <Vaul.Overlay {...props} ref={ref} />;
}

function Title({ className = "", ...props }: ComponentProps<typeof Vaul.Title>) {
  return <Vaul.Title {...props} className={useGlass() ? `folha-titulo ${className}` : className} />;
}

/**
 * Folha do app (vaul), com a API de sempre. No Liquid Glass ela sempre fecha com animação: o conteúdo não some antes da
 * folha, nem a folha some quando a tela a desmonta aberta. Importe daqui, nunca de "vaul".
 */
export const Drawer = { ...Vaul, Root, NestedRoot, Content, Overlay, Title };
