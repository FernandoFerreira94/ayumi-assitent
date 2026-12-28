import type { Ajuda } from "../tipos";
import { AGENDA } from "./agenda";
import { CADASTROS } from "./cadastros";
import { CLIENTES } from "./clientes";
import { CONEXOES } from "./conexoes";
import { CONTA } from "./conta";
import { DINHEIRO } from "./dinheiro";

export const AJUDAS: readonly Ajuda[] = [...AGENDA, ...DINHEIRO, ...CLIENTES, ...CADASTROS, ...CONEXOES, ...CONTA];
