"use client";

import type { ComponentProps } from "react";
import { Botao } from "./Botao";
import { Drawer } from "./Gaveta";

/**
 * Botão que abre uma folha e recebe a classe de quem usa (`triggerClassName`). Com cara de botão (`btn-tint`,
 * `btn-glass`) segue o `Botao`; linha, ícone ou ladrilho (`action-tile`) fica como a tela mandou: na gaveta dos
 * Próximos ele volta a `btn-glass` com ela fechada, e o vidro ficaria ligado fora da tela.
 */
export function Gatilho(props: ComponentProps<typeof Drawer.Trigger>) {
  const classe = props.className ?? "";
  return /\bbtn-(?:tint|glass)\b/.test(classe) && !/\baction-tile\b/.test(classe) ? (
    <Botao como={Drawer.Trigger} {...props} />
  ) : (
    <Drawer.Trigger {...props} />
  );
}
