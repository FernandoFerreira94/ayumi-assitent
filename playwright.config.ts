import { defineConfig, devices } from "@playwright/test";
import { FAKE_WHATSAPP_FILE } from "./tests/e2e/fake-whatsapp";

const { defaultBrowserType: _ignored, ...iphone } = devices["iPhone 15"];

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  // O app segue o idioma do aparelho: sem isto o Chromium dos testes pede inglês
  use: { baseURL: "http://localhost:3100", trace: "retain-on-failure", locale: "pt-BR" },
  projects: [
    {
      name: "iphone-15",
      // Os specs do celular continuam só aqui; os de tela larga rodam nos dois projetos abaixo
      testIgnore: /largura\.spec\.ts/,
      use: {
        ...iphone,
        browserName: "chromium",
        // Local: PW_CHROMIUM_PATH aponta para um Chromium já instalado. No CI usa o do `playwright install`.
        launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined },
      },
    },
    {
      name: "ipad-paisagem",
      testMatch: /(largura|tour-paginas)\.spec\.ts/,
      use: {
        browserName: "chromium",
        viewport: { width: 1024, height: 768 },
        hasTouch: true,
        launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined },
      },
    },
    {
      name: "desktop",
      // A página pública /s/<nome> (agendamento-online, link-acoes) também roda em tela larga
      testMatch: /(largura|agendamento-online|link-acoes|tour-paginas|historico-horario|vidro|vidro-painel|vidro-atendimento|vidro-clientes|vidro-agendar|vidro-ajustes|vidro-agendamento|vidro-padrao|feriados)\.spec\.ts/,
      use: {
        browserName: "chromium",
        viewport: { width: 1440, height: 900 },
        launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined },
      },
    },
  ],
  webServer: {
    command: "pnpm build && pnpm exec next start -p 3100",
    url: "http://localhost:3100/login",
    // e-mails liberados para os testes de cadastro
    // DATABASE_URL do processo vence o .env.local: o servidor de teste usa o mesmo banco _test dos testes
    env: {
      ALLOWED_EMAILS: "novo@e2e.test,sem-acesso@e2e.test",
      // e2e-vidro: conta que vê o Liquid Glass (glassEnabled), separada para não disputar o e2e-admin; e2e-vidro-link: dona do link de agendamento em vidro; e2e-admin-gaveta: gaveta dos Próximos; e2e-vidro-painel: Painel; e2e-vidro-atende: atendimento; e2e-vidro-clientes: clientes, espera e pendências; e2e-vidro-agendar: agendar; e2e-vidro-ajustes: ajustes, financeiro e serviços; e2e-vidro-agendamento: Ajustes > Agendamento online; e2e-vidro-equipe: ficha da equipe; e2e-vidro-sino: cards do sino
      ADMIN_USER_IDS: "e2e-admin,e2e-vidro,e2e-vidro-link,e2e-admin-gaveta,e2e-vidro-painel,e2e-vidro-atende,e2e-vidro-clientes,e2e-vidro-agendar,e2e-vidro-ajustes,e2e-vidro-agendamento,e2e-vidro-padrao,e2e-vidro-equipe,e2e-vidro-sino,e2e-idioma-antiga,e2e-idioma-es,e2e-idioma-nova,e2e-idioma-ajustes,e2e-idioma-equipe,e2e-idioma-passos,e2e-idioma-menu-en,e2e-idioma-menu-es",
      // Casca do Duet só nestas duas contas, sem vidro: sem placa de vídeo ele leva segundos para desenhar e atrasa a conversa
      DUET: "e2e-duet,e2e-duet-conversa,e2e-duet-folhas",
      // Os specs do visual antigo seguem valendo: o vidro só nas contas acima (os specs vidro-*). Em produção vale para todos
      LIQUID_GLASS: "admin",
      DATABASE_URL: process.env.DATABASE_URL ?? "",
      // WhatsApp falso do link público: o código de confirmação cai neste arquivo (só vale com o banco local _test)
      E2E: "1",
      E2E_FAKE_WHATSAPP_FILE: FAKE_WHATSAPP_FILE,
      // WhatsApp oficial: só muda salões marcados como Meta no banco _test; os IDs são falsos e a Meta não é chamada
      WHATSAPP_META_ENABLED: "1",
      META_APP_ID: "e2e",
      META_ES_CONFIG_ID: "e2e",
      META_GRAPH_VERSION: "v25.0",
    },
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
