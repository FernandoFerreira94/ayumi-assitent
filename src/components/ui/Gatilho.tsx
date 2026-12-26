"use client";

import type { ComponentProps } from "react";
import { Botao } from "./Botao";
import { Drawer } from "./Gaveta";

/**
 * Botão que abre uma folha e recebe a classe de quem usa (`triggerClassName`). Com cara de botão (`btn-tint`,
 * `btn-glass`) segue o `Botao`; linha, ícone ou ladrilho fica como a tela mandou.
 */
export function Gatilho(props: ComponentProps<typeof Drawer.Trigger>) {
  return /\bbtn-(?:tint|glass)\b/.test(props.className ?? "") ? (
    <Botao como={Drawer.Trigger} {...props} />
  ) : (
    <Drawer.Trigger {...props} />
  );
}
