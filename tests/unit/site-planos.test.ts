// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import plans from "@/features/billing/plans.json";
import { applyPlans, formatPrice } from "../../scripts/site-planos.mjs";

const read = (f: string) => readFileSync(`site/public/${f}`, "utf8");
const PAGES = ["index.html", "barbearia.html"] as const;

describe("formatPrice", () => {
  it("usa vírgula, separador de milhar e some com ,00", () => {
    expect(formatPrice(3990)).toBe("R$ 39,90");
    expect(formatPrice(3325)).toBe("R$ 33,25");
    expect(formatPrice(39900)).toBe("R$ 399");
    expect(formatPrice(129900)).toBe("R$ 1.299");
  });
});

describe("applyPlans", () => {
  for (const page of PAGES) {
    describe(page, () => {
      const html = read(page);

      it("é idempotente", () => {
        const once = applyPlans(html, plans);
        expect(applyPlans(once, plans)).toBe(once);
      });

      it("o HTML do repositório já está igual ao gerado por plans.json", () => {
        expect(html).toBe(applyPlans(html, plans));
      });

      it("não sobra texto de plano antigo", () => {
        expect(html).not.toMatch(/14 dias gr[aá]tis/i);
        expect(html).not.toMatch(/Testar 14 dias/i);
        expect(html).not.toContain("Essencial");
        expect(html).not.toContain("49,90");
      });

      it("tem os 4 cartões; Contratar leva ao app só nos planos disponíveis, os outros ficam 'Em breve'", () => {
        for (const p of plans.plans) {
          const href = new RegExp(
            `href="https://app\\.bubbly\\.app\\.br/login\\?criar=1(&amp;seg=barbearia)?&amp;plano=${p.id}&amp;ia=0&amp;periodo=m"`,
          );
          const off = new RegExp(`data-plan="${p.id}"[^>]*aria-disabled="true"[^>]*>Em breve</a>`);
          expect(html).toMatch(p.available ? href : off);
          expect(html).not.toMatch(p.available ? off : href);
        }
        expect(html.match(/class="plan[ "]/g)?.length).toBe(4);
      });

      it("preços do HTML vêm de plans.json", () => {
        expect(html).toMatch(/data-price="individual\.month"[^>]*>R\$ 39,90</);
        expect(html).toMatch(/data-price="individual\.monthEq"[^>]*>R\$ 33,25</);
        expect(html).toMatch(/data-price="empresa_2_3\.year"[^>]*>R\$ 1\.299</);
        expect(html).toMatch(/data-price="empresa_7_10\.ia\.month"[^>]*>R\$ 304,90</);
      });

      it("não tem e-mail no HTML (site público)", () => {
        expect(html).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i);
      });
    });
  }

  it("JSON-LD da página inicial é válido e traz o preço do Individual", () => {
    const m = read("index.html").match(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
    );
    const ld = JSON.parse(m![1]);
    expect(ld.offers.price).toBe("39.90");
    expect(ld.offers.priceCurrency).toBe("BRL");
    expect(JSON.stringify(ld)).not.toMatch(/14 dias/);
  });

  it("plano indisponível vira 'Em breve' sem link e volta a ter link quando fica disponível", () => {
    const html = read("barbearia.html");
    const off = structuredClone(plans);
    for (const p of off.plans) p.available = p.id === "individual";
    const closed = applyPlans(html, off);
    expect(closed).toMatch(/data-plan="empresa_2_3"[^>]*aria-disabled="true" tabindex="-1">Em breve<\/a>/);
    expect(closed).not.toContain("plano=empresa_4_6");
    expect(closed).toContain("&amp;seg=barbearia&amp;plano=individual&amp;ia=0&amp;periodo=m");

    const on = structuredClone(plans);
    for (const p of on.plans) p.available = true;
    const open = applyPlans(closed, on);
    expect(open).toContain(
      'href="https://app.bubbly.app.br/login?criar=1&amp;seg=barbearia&amp;plano=empresa_2_3&amp;ia=0&amp;periodo=m">Contratar</a>',
    );
    expect(open).not.toMatch(/aria-disabled|Em breve/);
  });

  it("muda o preço quando plans.json muda", () => {
    const changed = structuredClone(plans);
    changed.plans[0].monthCents = 4990;
    const out = applyPlans(read("index.html"), changed);
    expect(out).toMatch(/data-price="individual\.month"[^>]*>R\$ 49,90</);
    expect(out).toContain('"price":"49.90"');
  });

  it("esconde o que é só do lançamento quando launchFree é false", () => {
    const off = applyPlans(read("index.html"), { ...plans, launchFree: false });
    const tags = off.match(/<[^>]*data-launch-free[^>]*>/g) ?? [];
    expect(tags.length).toBeGreaterThan(0);
    for (const t of tags) expect(t).toMatch(/\shidden[\s>]/);
    const on = read("index.html").match(/<[^>]*data-launch-free[^>]*>/g) ?? [];
    for (const t of on) expect(t).not.toMatch(/\shidden[\s>]/);
  });
});
