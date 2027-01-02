"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useBond } from "@/components/brand/bond-store";
import { diaDe, humorAgora } from "@/components/brand/humor";
import { Mascot } from "@/components/brand/Mascot";
import { seasonOn } from "@/components/brand/season";
import { useHora } from "@/components/brand/useHora";
import { useMascotKind } from "@/components/brand/useMascotKind";
import { speak } from "@/components/brand/voice";
import { useWeather } from "@/components/brand/useWeather";
import { Contador } from "@/components/ui/Contador";
import { Dica } from "@/components/ui/Dica";
import { GlassFill } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";
import { seguirVidro } from "@/components/ui/seguirVidro";
import { falar, repouso, useToqueNoMascote } from "@/features/duet/mascote";
import { useDuet } from "@/features/duet/useDuet";
import { useGlass } from "@/features/glass/useGlass";
import { setValuesHidden, useValuesHidden } from "@/features/finance/hide-values";
import { formatBRL, todayStr } from "@/lib/dates";
import { nowLine, outfitFor, weatherLine } from "@/features/owner-notices/weather";
import type { Briefing } from "./briefing";
import { SpeechBubble } from "./SpeechBubble";
import { agendaLines, HIGHLIGHT, type MascotFacts, moneyLines, openingLine, rotation, type Say } from "./mascot-lines";

/** Balão na tela antes de sumir sozinho. */
const SHOW_MS = 6000;
/** Intervalo sem balão até a próxima fala. */
const GAP_MS = 9000;
/** A primeira fala espera a tela assentar. */
const FIRST_MS = 700;
/** Quanto dura a cara do toque e a do dinheiro que entrou. */
const TOQUE_MS = 3200;
const MOEDA_MS = 4000;

const MASKED = "R$ •••••";
const BRL = { style: "currency", currency: "BRL" } as const;

/** Fala com números, horas e valores em destaque (split com grupo mantém os trechos que casam nos ímpares). */
function Spoken({ text }: { text: string }) {
  return text.split(HIGHLIGHT).map((part, n) => (n % 2 ? <strong key={n} className="text-primary-text">{part}</strong> : part));
}

/**
 * Topo do Painel: o mascote (maior) com a fala do dia num balão que aparece e some sozinho, alternando as
 * informações, e à direita os ganhos do dia (recebido x o que falta) com olhinho para esconder os valores.
 * Tocar na Bolha mostra a próxima fala; tocar no balão fecha. Hoje, a roupa segue o clima de agora e as falas
 * do tempo (agora e previsão do dia), do dinheiro e da agenda (vagas de hoje, amanhã) alternam um assunto por vez.
 */
export function DayHero({
  briefing,
  isToday,
  receivedCents,
  forecastCents,
  facts,
  name = null,
}: {
  briefing: Briefing;
  isToday: boolean;
  /** null: quem vê não recebe os ganhos do dia (gerente); a caixa de ganhos não aparece */
  receivedCents: number | null;
  forecastCents: number | null;
  /** Só hoje: vagas livres, amanhã e o mês (ver `loadMascotFacts`). */
  facts?: MascotFacts;
  /** Primeiro nome de quem está logado, para o mascote chamar. */
  name?: string | null;
}) {
  const weather = useWeather();
  const glass = useGlass();
  const mascotBox = useRef<HTMLDivElement>(null);
  const hidden = useValuesHidden() !== false;
  const kind = useMascotKind();
  const { level } = useBond();
  const say: Say = (moment, vars) => speak(kind, level, moment, { nome: name, ...vars });
  const sky = isToday && weather ? [nowLine(weather.now), weatherLine(weather.today)] : [];
  const money = moneyLines(
    { isToday, receivedCents, forecastCents, monthReceivedCents: facts?.monthReceivedCents },
    hidden,
    say,
  );
  const [first, ...rest] = briefing.lines;
  const agenda = [...rest, ...(isToday && facts ? agendaLines(facts, briefing.active, say) : [])];
  const opening = openingLine(briefing, isToday, name, say);
  const lines = [...(opening ? [opening] : []), ...rotation(first, [sky, money, agenda])];
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const [hop, setHop] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // O mascote reage à hora, ao dia, ao toque e ao dinheiro
  const hora = useHora();
  const [toques, setToques] = useState(0);
  useEffect(() => {
    const volta = setTimeout(() => setToques(0), TOQUE_MS);
    return () => clearTimeout(volta);
  }, [hop]);
  // Dinheiro que entrou = o recebido de hoje subiu com a tela aberta; passar por outro dia recomeça a conta
  const hoje = isToday ? receivedCents : null;
  const [visto, setVisto] = useState(hoje);
  const [moeda, setMoeda] = useState(0);
  if (hoje !== visto) {
    setVisto(hoje);
    setMoeda(visto !== null && hoje !== null && hoje > visto ? hoje : 0);
  }
  useEffect(() => {
    if (!moeda) return;
    const fim = setTimeout(() => setMoeda(0), MOEDA_MS);
    return () => clearTimeout(fim);
  }, [moeda]);
  const humor = humorAgora({
    recebeu: moeda > 0,
    toques,
    dia: isToday ? diaDe(briefing, facts?.freeToday) : "normal",
    hora: isToday ? hora : null,
  });
  const dormindo = humor.mood === "dormindo";
  const roupa = isToday && weather && !dormindo ? outfitFor(weather.now) : undefined;
  // Fantasiado ou agasalhado, não sobra mão: só o cobertor e a moeda aparecem por cima
  const vestido = !!roupa || (hora !== null && !!seasonOn(todayStr()));
  const objeto = vestido && humor.objeto !== "cobertor" && humor.objeto !== "moeda" ? undefined : humor.objeto;

  // Casca do Duet: quem mostra a cara e a fala é o mascote do topo; aqui ficam só os ganhos
  const duet = useDuet();
  const proxima = useRef(0);
  const falas = useRef(lines);
  useEffect(() => {
    falas.current = lines;
  });
  useEffect(() => {
    if (duet) repouso({ mood: humor.mood, objeto, weather: roupa });
  }, [duet, humor.mood, objeto, roupa]);
  const dizer = useCallback(() => {
    const fala = falas.current[proxima.current++ % Math.max(falas.current.length, 1)];
    if (fala) falar({ mood: "happy", texto: fala, ms: SHOW_MS });
  }, []);
  // Uma fala ao chegar; as outras saem ao tocar no mascote
  useEffect(() => {
    if (!duet) return;
    const id = setTimeout(dizer, FIRST_MS);
    return () => clearTimeout(id);
  }, [duet, dizer]);
  const tocou = useCallback(() => {
    setHop((n) => n + 1);
    setToques((n) => (n % 4) + 1);
    dizer();
  }, [dizer]);
  useToqueNoMascote(duet ? tocou : null);

  // Ciclo: aparece, fica SHOW_MS, some, espera GAP_MS e volta com a próxima fala
  useEffect(() => {
    clearTimeout(timer.current);
    if (duet) return;
    timer.current = setTimeout(
      () => {
        if (shown) setShown(false);
        else {
          setI((n) => n + 1);
          setShown(true);
        }
      },
      shown ? SHOW_MS : i === 0 ? FIRST_MS : GAP_MS,
    );
    return () => clearTimeout(timer.current);
  }, [shown, i, duet]);

  // i começa em 1 na primeira fala: o resumo do dia
  const line = lines[(Math.max(i, 1) - 1) % lines.length];

  if (duet)
    return receivedCents !== null && forecastCents !== null ? (
      <div className="mb-3 flex">
        <DayEarnings isToday={isToday} receivedCents={receivedCents} forecastCents={forecastCents} glass={glass} />
      </div>
    ) : null;

  const mascot = (
    <button
      type="button"
      aria-label={shown ? "Ver a próxima fala do mascote" : "Ouvir o mascote"}
      onClick={() => {
        setHop((n) => n + 1);
        setI((n) => n + 1);
        setShown(true);
        setToques((n) => (n % 4) + 1);
      }}
      data-abertura-alvo=""
      className="grid size-21 shrink-0 place-items-center rounded-full"
    >
      {/* key muda a cada toque: remonta e a animação de pulo roda de novo */}
      <span key={hop} className={hop ? "mascot-hop" : "mascot-float"}>
        <span key={humor.mood} className="mascot-troca">
          <Mascot size={80} mood={humor.mood} objeto={objeto} weather={roupa} idle={humor.mood === "neutral"} />
        </span>
      </span>
    </button>
  );
  // Balão por cima dos ganhos, saindo da Bolha; some sozinho ou ao toque
  const bubble = (
    <div aria-live="polite" className="pointer-events-none absolute inset-y-0 left-[88px] right-0 flex items-center">
      {shown ? (
        <SpeechBubble key={i} onClick={() => setShown(false)} label={`${line} Toque para fechar.`}>
          {line === undefined ? null : <Spoken text={line} />}
        </SpeechBubble>
      ) : null}
    </div>
  );

  // Em vidro, os ganhos ficam presos no topo do celular e a Bolha rola com a página: duas peças irmãs, uma sobre a outra
  if (glass && receivedCents !== null && forecastCents !== null) {
    return (
      <div className="topo-vidro">
        <div ref={mascotBox} className="topo-bolha">
          {mascot}
          {bubble}
        </div>
        <StickyEarnings mascot={mascotBox} isToday={isToday} receivedCents={receivedCents} forecastCents={forecastCents} />
      </div>
    );
  }

  return (
    <div className="relative mb-3 flex items-center gap-3">
      {mascot}
      {receivedCents !== null && forecastCents !== null ? (
        <DayEarnings isToday={isToday} receivedCents={receivedCents} forecastCents={forecastCents} />
      ) : (
        <div className="min-h-21 flex-1" />
      )}
      {bubble}
    </div>
  );
}

type Earnings = { isToday: boolean; receivedCents: number; forecastCents: number };

/** Ganhos em vidro: quando a Bolha sai pela borda de cima, o cartão preso ocupa a largura toda. */
function StickyEarnings({ mascot, ...earnings }: Earnings & { mascot: React.RefObject<HTMLDivElement | null> }) {
  const box = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = mascot.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setWide(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, [mascot]);
  useEffect(() => seguirVidro(box.current), [wide]);
  return (
    <div ref={box} className="topo-ganhos" data-largo={wide || undefined}>
      <DayEarnings {...earnings} glass />
    </div>
  );
}

/** Rosca do dia: recebido (concluídos) sobre o previsto; o resto é o que falta receber. */
function DayEarnings({
  isToday,
  receivedCents,
  forecastCents,
  glass = false,
}: Earnings & { glass?: boolean }) {
  const hidden = useValuesHidden();
  const masked = hidden !== false;
  const missing = Math.max(forecastCents - receivedCents, 0);
  const pct = forecastCents > 0 ? Math.min(receivedCents / forecastCents, 1) : 0;
  const R = 22;
  const C = 2 * Math.PI * R;
  const money = (c: number) => (masked ? MASKED : formatBRL(c));

  return (
    <section
      aria-label={isToday ? "Ganhos de hoje" : "Ganhos do dia"}
      data-glass-host={glass ? "" : undefined}
      className="glass flex min-h-21 min-w-0 flex-1 items-center gap-3 rounded-3xl py-2.5 pl-3 pr-1"
    >
      {glass ? <GlassFill kind="clear" parado /> : null}
      <div className="relative grid size-14 shrink-0 place-items-center">
        <svg viewBox="0 0 56 56" className="size-14 -rotate-90" aria-hidden="true">
          <circle cx="28" cy="28" r={R} fill="none" stroke="var(--soft)" strokeWidth="7" />
          {pct > 0 ? (
            <circle
              cx="28"
              cy="28"
              r={R}
              fill="none"
              stroke="var(--primary)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${C * pct} ${C}`}
              className="earn-arc"
            />
          ) : null}
        </svg>
        <span className="absolute text-[11px] font-bold tabular-nums text-primary-text">
          {forecastCents > 0 ? `${Math.round(pct * 100)}%` : "–"}
        </span>
      </div>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
          {isToday ? "Recebido hoje" : "Recebido no dia"}
        </p>
        <p className="truncate text-lg font-bold tabular-nums" data-money>
          {masked ? (
            MASKED
          ) : (
            <Contador value={receivedCents / 100} format={BRL}>
              {formatBRL(receivedCents)}
            </Contador>
          )}
        </p>
        {forecastCents === 0 ? (
          <p className="truncate text-xs font-semibold text-muted">Nada previsto ainda</p>
        ) : (
          <>
            <p className="truncate text-xs font-semibold tabular-nums text-muted">Falta {money(missing)}</p>
            <p className="truncate text-xs font-semibold tabular-nums text-muted">Previsto {money(forecastCents)}</p>
          </>
        )}
      </div>
      <Dica text={masked ? "Mostrar valores" : "Esconder valores"} className="shrink-0 self-start">
      <button
        type="button"
        onClick={() => setValuesHidden(!masked)}
        aria-pressed={masked}
        aria-label={masked ? "Mostrar valores" : "Esconder valores"}
        className="grid size-11 shrink-0 place-items-center self-start rounded-full text-muted"
      >
        <Icon name={masked ? "eyeOff" : "eye"} size={20} />
      </button>
      </Dica>
    </section>
  );
}
