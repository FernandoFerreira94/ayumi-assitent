import { trialInfo } from "@/features/billing/trial";
import { TopBanner } from "./TopBanner";

/** Faixa dos últimos 3 dias do teste grátis; no último dia diz "hoje". */
export function TrialBanner({ trialEndsAt, lastDay, iosStore }: { trialEndsAt: Date; lastDay: boolean; iosStore?: boolean }) {
  const { daysLeft } = trialInfo(trialEndsAt, new Date());
  const text = lastDay
    ? "Seu teste grátis acaba hoje."
    : `Seu teste grátis acaba em ${daysLeft} ${daysLeft === 1 ? "dia" : "dias"}.`;
  return <TopBanner text={text} cta="Assinar" icon="hourglass" iosStore={iosStore} />;
}
