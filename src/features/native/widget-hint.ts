import type { InstallPlatform } from "@/features/install/platform";

/** Onde o widget fica: os mesmos textos na entrada da dona e do profissional. */
export const WIDGET_TITLE = "Coloque o Bubbly na tela do celular";
export const WIDGET_PITCH = "Pelo app, o seu próximo horário fica na tela do celular.";

const ANDROID = [
  "Segure um espaço vazio da tela inicial",
  "Toque em “Widgets”",
  "Escolha Bubbly › “Próximo horário”",
] as const;
const IPHONE = [
  "Segure um espaço vazio da tela inicial",
  "Toque em “Editar” e em “Adicionar Widget”",
  "Procure por Bubbly e escolha o tamanho",
] as const;

export const widgetSteps = (platform: InstallPlatform): readonly [string, string, string] =>
  platform === "ios" ? IPHONE : ANDROID;
