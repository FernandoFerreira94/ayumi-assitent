# Widget do iPhone · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** widget "Próximo horário" no iPhone, igual ao do Android.

**Architecture:** extensão WidgetKit `BubblyWidget` no projeto do Capacitor. O app guarda a chave no Keychain compartilhado pelo plugin local `BubblyWidget` (mesmo contrato do Android); a extensão busca `/api/v1/widget/agenda`, guarda a última agenda e monta a linha do tempo com cada virada de horário.

**Tech Stack:** Swift 5, WidgetKit, SwiftUI, XCTest, Capacitor 8; web em TypeScript/Vitest. Sem dependência nova.

**Spec:** [desenho](../../specs/2026-12-28-widget-iphone-design.md)

## Global Constraints
- App e extensão instalam no iOS 15. Bundle da extensão: `br.app.bubbly.widget`. Grupo do Keychain: `$(AppIdentifierPrefix)br.app.bubbly.shared`, com o grupo do app primeiro na lista (é onde a Siri grava).
- Textos idênticos aos de `WidgetView.java`. Chave e nomes nunca vão para log.
- Só https no host do app; sem seguir redirecionamento; corpo até 256 KB; 10 s.
- Merge só com o perfil `bubbly_widget_appstore` no Codemagic.

## Review Focus
1. Resposta 200 que não é agenda (login de Wi-Fi) mantém a última agenda (Tarefa 1).
2. Trocar de conta nunca mostra a agenda anterior (Tarefa 1: cache guarda o dono).
3. Virada do dia sem internet: "amanhã" vira "hoje"; dois dias depois, sem agenda velha (Tarefa 1).
4. Reinstalar o app não reaproveita a chave antiga do Keychain (Tarefa 2).
5. Widget recusado (401) volta a ligar quando o app volta para a frente (Tarefa 3).

## Tarefas
### 1. Regra e busca (`mobile/ios/App/BubblyWidget/`)
- [ ] `WidgetAgenda.swift`: `static func parse(_ data: Data) -> WidgetAgenda?` (v = 1 e 2 dias).
- [ ] `WidgetState.swift`: `static func of(linked: Bool, agenda: WidgetAgenda?, now: Int64) -> WidgetState`, porte de `WidgetView.of`; `static func moments(agenda:now:) -> [Int64]`: agora, cada `nextChange` até o fim da agenda e o instante em que ela fica velha (60 min).
- [ ] `WidgetClient.swift`: `static func decide(status: Int, body: Data) -> Outcome` (`save`, `unlink`, `keep`) e a busca.
- [ ] `BubblyWidgetTests/WidgetStateTests.swift`: os casos de `WidgetViewTest.java`, `decide` e `moments`.

### 2. App (`mobile/ios/App/App/Widget/`)
- [ ] `WidgetStore.swift` (nos dois alvos): `read`, `save`, `clear`. `WidgetPlugin.swift`: `status`, `link`, `unlink`; marca no `UserDefaults` para achar chave de outra instalação; recarrega o widget ao ligar, desligar e ir para o fundo.
- [ ] `trustedBase` e `NoRedirect` saem da Siri para arquivos comuns.
- [ ] Projeto Xcode: alvos `BubblyWidget` (embutido) e `BubblyWidgetTests`, entitlements, privacidade.

### 3. Web
- [ ] `widgetPlugin()` passa a valer no iPhone; `useDeviceLink` comum ao widget e à Siri, com nova tentativa ao voltar para a frente. Testes em `tests/unit/siri-link.test.tsx` e `widget-link`.
- [ ] Passos do primeiro acesso por aparelho (`widget-hint.ts`): iPhone = "Segure um espaço vazio da tela inicial", "Toque em “Editar” e em “Adicionar Widget”", "Procure por Bubbly".

### 4. Desenho e prova
- [ ] `WidgetScreens.swift`: pequeno, médio, grande e recado. `WidgetShots.swift` grava imagem de cada um, claro e escuro.
- [ ] `.github/workflows/ios.yml`: num Mac do GitHub, roda os testes, compila o app inteiro e publica as imagens.
- [ ] `codemagic.yaml`: perfil novo no `ios-testflight`. Fichas `widget.md` e `apps-loja.md`, com os passos de publicação.
