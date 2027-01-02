"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { FEEDBACK_MOOD, type FeedbackMood } from "@/components/brand/moods";
import {
  createToaster,
  GlassToast,
  GlassToastAction,
  GlassToastClose,
  GlassToastDescription,
  GlassToaster,
  GlassToastTitle,
} from "@/components/liquid-glass/glass-toast";
import { setToastSink } from "./toast-sink";
import { useTranslations } from "next-intl";

type Data = { mood: FeedbackMood };

/** Os mesmos avisos do notify, na pilha de vidro. Só existe para a conta com a chave. */
export function GlassToasts() {
  const t = useTranslations("ui");
  // 4 s: o mesmo tempo do Sonner
  const [toaster] = useState(() => createToaster<ReactNode>({ duration: 4000 }));
  useEffect(() => {
    setToastSink({
      show: ({ kind, title, description, duration, action, cancel, id, mood = kind }) => {
        const options = {
          id: id === undefined ? undefined : String(id),
          title,
          description,
          type: kind,
          ...(duration === undefined ? null : { duration }),
          action: action && { label: action.label, onAction: action.onClick },
          cancel: cancel && { label: cancel.label, onCancel: cancel.onClick },
          data: { mood } satisfies Data,
        };
        return toaster(options);
      },
      dismiss: (id) => toaster.dismiss(id === undefined ? undefined : String(id)),
      // O Sonner numera os dele; os ids da pilha são texto
      owns: (id) => typeof id === "string",
    });
    return () => setToastSink(null);
  }, [toaster]);
  return (
    <GlassToaster
      toaster={toaster}
      side="top"
      align="center"
      offset={14}
      gather={false}
      title={t("avisos")}
      aria-label={t("avisos")}
      // Com uma folha aberta, só o que tem aria-live continua ao alcance do leitor de tela. Quem fala é o kit; aqui fica "off"
      aria-live="off"
      tint={0.8}
      optics={{ borderColor: "#8b78e6", borderAlpha: 0.55, borderWidth: 1 }}
      className="avisos-app"
    >
      {(item) => (
        <GlassToast icon={<Mascot mood={FEEDBACK_MOOD[(item.data as Data).mood]} size={36} />}>
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-x-2 gap-y-1.5">
            <div className="flex min-w-0 flex-[1_1_9rem] flex-col gap-0.5">
              <GlassToastTitle />
              <GlassToastDescription />
            </div>
            {item.cancel ? <GlassToastClose action={item.cancel.onCancel}>{item.cancel.label}</GlassToastClose> : null}
            <GlassToastAction />
          </div>
        </GlassToast>
      )}
    </GlassToaster>
  );
}
