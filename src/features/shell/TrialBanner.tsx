import { useTranslations } from "next-intl";
import { trialInfo } from "@/features/billing/trial";
import { TopBanner } from "./TopBanner";

/** Faixa dos últimos 3 dias do teste grátis; no último dia diz "hoje". */
export function TrialBanner({ trialEndsAt, lastDay, iosStore }: { trialEndsAt: Date; lastDay: boolean; iosStore?: boolean }) {
  const t = useTranslations("ui.faixa");
  const { daysLeft } = trialInfo(trialEndsAt, new Date());
  const text = lastDay ? t("testeHoje") : t("testeDias", { n: daysLeft });
  return <TopBanner text={text} cta={t("assinar")} icon="hourglass" iosStore={iosStore} />;
}
