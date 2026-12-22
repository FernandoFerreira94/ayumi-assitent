# Animação de scroll da /barbearia · plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** trocar o scroll do topo da `/barbearia` pela cena do Topete aprovada na prancha e somar passos empilhando e mascote final pulando.

**Architecture:** página estática; cena em GSAP timeline com ScrollTrigger (pin no `#hero`), medidas por função com `invalidateOnRefresh`; utilitários (canvas de ferramentas e Lenis) em `js/topete.js`.

**Tech Stack:** HTML/CSS/JS puros, GSAP 3.12.5, ScrollTrigger, Lenis 1.1.13 (já em `site/public/js/`).

**Spec:** `docs/superpowers/arquivo/specs/2026-12-04-barbearia-scroll-design.md`. Prancha aprovada: `Projetos\bubbly\prancha-scroll-barbearia\` (PC).

## Global Constraints
- Nada fora de `site/`; seção `#planos` e `.segsw` intocadas.
- Sem dependência nova; scripts só do próprio site (CSP).
- Movimento reduzido = página parada.

## Review Focus
- Celular 320×568: cartões, celular e Topete sem cortar nem cobrir o header.
- Recarregar no meio do scroll: o Topete deve continuar no lugar certo (medida sem o transform já aplicado).
- Redimensionar a janela: posições recalculadas (`invalidateOnRefresh`).
- Aba escondida / topo fora da tela: canvas para de desenhar.
- Leitor de tela: cena `aria-hidden`, conteúdo real continua no HTML.

---

### Task 1: Cena do topo + utilitários
**Files:** Create `site/public/js/topete.js` (`window.toolField(canvas)`, `window.topeteSmooth()`); Modify `site/public/barbearia.html` (CSS `.tstage/.tfeat/.tool/.tph/.crew-bg`, HTML do palco, script da cena).
- [x] Implementar conforme a prancha (feito na prancha, mesmo código).
- [x] Verificar com Playwright em 1440×900, 390×844, 375×667, 320×568: sem erro no console, cada fase visível.
- [x] Commit.

### Task 2: Passos empilhando, final pulando, olhos abertos
**Files:** Modify `site/public/barbearia.html`.
- [x] `.st` escala .93 quando o próximo chega; `#fim figure svg` entra com elastic; olhos `.eyes` abertos nos mascotes, piscada a cada 4,2 s e olhar seguindo o cursor no Topete.
- [x] Verificar prints e movimento reduzido (`reducedMotion: "reduce"` → sem `.anim`).
- [x] Commit.

### Task 3: Revisão e entrega
- [x] Revisão por subagente Sonnet novo: pin no celular baixo escondia o botão (pin agora começa no fim do topo), troca de largura recalcula, cartões em lista para leitor de tela, canvas não refaz no resize da barra do Safari.
- [ ] Corrigir apontamentos, atualizar `site/README.md`, PR, CI verde, merge.
