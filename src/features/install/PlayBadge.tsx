import { useTranslations } from "next-intl";
import Image from "next/image";
import { PLAY_STORE_URL } from "./store";

// Arte oficial do Google, sem edição. A imagem tem margem transparente em cima e embaixo:
// o selo em si ocupa 192 dos 250 px de altura, então com 200 px de largura ele tem cerca de 59 px.
const ART_WIDTH = 646;
const ART_HEIGHT = 250;

export function PlayBadge({ width = 200, className }: { width?: number; className?: string }) {
  const t = useTranslations("ui");
  return (
    <a href={PLAY_STORE_URL} aria-label={t("app.baixarAndroid")} className={className}>
      <Image
        src="/icons/google-play-pt-br.png"
        alt={t("app.baixarAndroid")}
        width={width}
        height={Math.round((width * ART_HEIGHT) / ART_WIDTH)}
        unoptimized
      />
    </a>
  );
}
