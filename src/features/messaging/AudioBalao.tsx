"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GlassFill } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";

/** Um áudio por vez: tocar outro pausa o que estava tocando. */
let playing: HTMLAudioElement | null = null;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

type State = "loading" | "ready" | "failed";

/**
 * Áudio que a cliente mandou (prancha 12, opção 1): tocar, arrastar a linha e o tempo. O som não fica no Bubbly: é
 * baixado do WhatsApp quando o balão aparece na tela e inteiro, porque o iPhone só avança num arquivo já baixado.
 */
export function AudioBalao({ id, name, time }: { id: string; name: string; time: string }) {
  const root = useRef<HTMLDivElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const [state, setState] = useState<State>("loading");
  const [src, setSrc] = useState<string>();
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [total, setTotal] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const stop = new AbortController();
    let url: string | undefined;
    const load = async () => {
      try {
        const res = await fetch(`/api/conversas/audio/${id}`, { signal: stop.signal });
        if (!res.ok) throw new Error(String(res.status));
        const blob = await res.blob();
        if (stop.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
        // Não espera o tempo do áudio: no modo de pouca energia o iPhone só o lê ao tocar
        setState("ready");
      } catch {
        if (!stop.signal.aborted) setState("failed");
      }
    };
    const seen = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      seen.disconnect();
      void load();
    });
    seen.observe(el);
    return () => {
      seen.disconnect();
      stop.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, attempt]);

  useEffect(() => {
    const el = audio.current;
    return () => {
      el?.pause();
      if (playing === el) playing = null;
    };
  }, []);

  const press = () => {
    if (state === "failed") {
      setSrc(undefined);
      setState("loading");
      setAttempt((n) => n + 1);
      return;
    }
    const el = audio.current;
    if (!el || state !== "ready") return;
    if (!el.paused) return el.pause();
    if (playing && playing !== el) playing.pause();
    playing = el;
    void el.play().catch(() => setState("failed"));
  };

  const seek = useCallback(
    (to: number) => {
      const el = audio.current;
      if (!el || !total) return;
      el.currentTime = Math.min(Math.max(to, 0), total);
      setAt(el.currentTime);
    },
    [total],
  );
  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.type === "pointerdown") e.currentTarget.setPointerCapture?.(e.pointerId);
    else if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) return;
    const box = e.currentTarget.getBoundingClientRect();
    seek(((e.clientX - box.left) / box.width) * total);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const to = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1, Home: 0, End: total }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    seek(to);
  };

  const label = {
    loading: `Baixando o áudio de ${name}`,
    failed: "Tentar baixar de novo",
    ready: on ? `Pausar áudio de ${name}` : `Tocar áudio de ${name}${total ? `, ${clock(total)}` : ""}`,
  }[state];

  return (
    // A conversa lê o que chega; o tempo correndo não pode ser lido a cada segundo
    <div ref={root} aria-live="off" className="audio-balao rounded-xl rounded-tl-sm bg-surface shadow-sm">
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setTotal(e.currentTarget.duration)}
        onError={() => src && setState("failed")}
        onPlay={() => setOn(true)}
        onPause={() => setOn(false)}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onEnded={() => seek(0)}
      />
      <button
        type="button"
        onClick={press}
        disabled={state === "loading"}
        aria-label={label}
        data-glass-host=""
        className="audio-tocar focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <GlassFill kind="action" />
        {state === "loading" ? (
          <span aria-hidden="true" className="audio-girando" />
        ) : state === "failed" ? (
          <Icon name="refresh" size={22} />
        ) : (
          <svg viewBox="0 0 24 24" className="size-6" fill="currentColor" aria-hidden="true">
            {on ? <path d="M7 5.5h3.5v13H7zM13.5 5.5H17v13h-3.5z" /> : <path d="M8 5.5v13l11-6.5z" />}
          </svg>
        )}
      </button>
      <div className="min-w-0 flex-1">
        {state === "ready" ? (
          <div
            role="slider"
            tabIndex={0}
            aria-label="Posição do áudio"
            aria-valuemin={0}
            aria-valuemax={Math.round(total)}
            aria-valuenow={Math.round(at)}
            aria-valuetext={`${clock(at)} de ${clock(total)}`}
            onPointerDown={drag}
            onPointerMove={drag}
            onKeyDown={onKey}
            // A folha fecha com o dedo arrastando: aqui o arrasto é da linha
            data-vaul-no-drag=""
            className="audio-linha rounded-lg focus-visible:outline-2 focus-visible:outline-primary"
            style={{ "--p": total ? at / total : 0 } as React.CSSProperties}
          >
            <span />
          </div>
        ) : (
          <p role={state === "failed" ? "alert" : undefined} className="truncate text-sm font-semibold leading-5">
            {state === "failed" ? "O áudio não baixou" : "Baixando o áudio"}
          </p>
        )}
        <p className="flex justify-between gap-2 text-xs font-semibold leading-4 tabular-nums">
          <span className={state === "ready" ? undefined : "text-muted"}>
            {state === "ready" ? clock(on || at ? at : total) : state === "failed" ? "Toque para tentar" : "Só um instante"}
          </span>
          <span className="text-muted">{time}</span>
        </p>
      </div>
    </div>
  );
}
