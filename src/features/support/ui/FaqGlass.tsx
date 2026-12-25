"use client";

// Dúvidas em blocos de vidro que se separam ao abrir. Só a conta com a chave baixa este arquivo (React.lazy).
import Link from "next/link";
import "@/components/ui/vidro-motor";
import {
  GlassAccordion,
  GlassAccordionContent,
  GlassAccordionItem,
  GlassAccordionTrigger,
} from "@/components/liquid-glass/glass-accordion";
import { FAQ } from "./faq";

export function FaqGlass() {
  return (
    <GlassAccordion variant="tiles" className="faq-vidro">
      {FAQ.map((f) => (
        <GlassAccordionItem key={f.q} value={f.q}>
          <GlassAccordionTrigger>{f.q}</GlassAccordionTrigger>
          <GlassAccordionContent>
            {f.a}{" "}
            {f.href ? (
              <Link href={f.href} className="inline-flex min-h-11 items-center font-bold text-primary-text underline">
                {f.link}
              </Link>
            ) : null}
          </GlassAccordionContent>
        </GlassAccordionItem>
      ))}
    </GlassAccordion>
  );
}
