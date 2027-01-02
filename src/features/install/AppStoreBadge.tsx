import { useTranslations } from "next-intl";
import Image from "next/image";
import { APP_STORE_URL } from "./store";

// Arte oficial da Apple, sem edição (mínimo de 40 px de altura). As medidas são o viewBox do SVG.
const ART_WIDTH = 119.66407;
const ART_HEIGHT = 40;

export function AppStoreBadge({ height = 52, className }: { height?: number; className?: string }) {
  const t = useTranslations("ui");
  return (
    <a href={APP_STORE_URL} aria-label={t("app.baixarIos")} className={className}>
      <Image
        src="/icons/app-store-pt-br.svg"
        alt={t("app.baixarIos")}
        width={Math.round((height * ART_WIDTH) / ART_HEIGHT)}
        height={height}
        unoptimized
      />
    </a>
  );
}
