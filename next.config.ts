import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Identifica esta versão do app: o navegador compara com /api/version para saber se há atualização.
const BUILD_ID = process.env.RAILWAY_GIT_COMMIT_SHA || process.env.GITHUB_SHA || `local-${Date.now()}`;

// Política de conteúdo (bloqueia o que não está na lista). Serviço externo novo no navegador = incluir aqui;
// os testes e2e falham se o navegador acusar violação.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob: https://*.googleusercontent.com",
  // Áudio do cliente na conversa: baixado pelo servidor e tocado da memória do aparelho
  "media-src 'self' blob:",
  "connect-src 'self' https://*.sentry.io https://api.bigdatacloud.net",
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
].join("; ");

// Página do sinal (/p/<token>): o Brick de cartão do Mercado Pago carrega o SDK, campos seguros em iframe e a
// prevenção a fraude dos domínios dele. Só nesta página; o resto do app segue com a política de cima.
const MP = "https://*.mercadopago.com https://*.mercadolibre.com https://*.mercadolivre.com https://*.mlstatic.com";
const PAY_CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://sdk.mercadopago.com ${MP}`,
  `style-src 'self' 'unsafe-inline' ${MP}`,
  `font-src 'self' data: ${MP}`,
  `img-src 'self' data: blob: ${MP}`,
  `connect-src 'self' https://*.sentry.io ${MP}`,
  `frame-src ${MP}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

// Ajustes > WhatsApp: o cadastro oficial (Embedded Signup) carrega o SDK e a janela da Meta. Só nesta página.
const META_CSP = CSP.replace("script-src 'self' 'unsafe-inline'", "script-src 'self' 'unsafe-inline' https://connect.facebook.net https://*.facebook.com")
  .replace("connect-src 'self'", "connect-src 'self' https://connect.facebook.net https://*.facebook.com")
  .concat("; frame-src https://*.facebook.com");

const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
  { key: "Content-Security-Policy", value: CSP },
];

// Painel do dono: nunca em cache, nunca indexado e sem mandar o endereço para outro site (somam aos de cima).
const ADMIN_HEADERS = [
  { key: "Cache-Control", value: "no-store" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Referrer-Policy", value: "no-referrer" },
];

// Página do sinal: o link é a credencial, então nada de cache, indexação nem mandar o endereço adiante
const PAY_HEADERS = [
  { key: "Cache-Control", value: "no-store" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Referrer-Policy", value: "no-referrer" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/p/:token", headers: [{ key: "Content-Security-Policy", value: PAY_CSP }, ...PAY_HEADERS] },
      { source: "/ajustes/whatsapp", headers: [{ key: "Content-Security-Policy", value: META_CSP }] },
      { source: "/admin", headers: ADMIN_HEADERS },
      { source: "/admin/:path*", headers: ADMIN_HEADERS },
    ];
  },
  // A Siri saiu do PWA (vai nativa no app da loja, sem ligar/desligar): link antigo cai na lista de Ajustes.
  async redirects() {
    return [
      { source: "/ajustes/siri", destination: "/ajustes", permanent: false },
      // Endereço antigo do estúdio: hoje mora em Ajustes > Estabelecimento
      { source: "/ajustes/endereco", destination: "/ajustes/estabelecimento#endereco", permanent: false },
      // 23/11: privacidade e termos moram no site público (URLs do Branding do Google OAuth)
      { source: "/privacidade", destination: "https://bubbly.app.br/privacidade", permanent: false },
      { source: "/termos", destination: "https://bubbly.app.br/termos", permanent: false },
    ];
  },
  env: { NEXT_PUBLIC_BUILD_ID: BUILD_ID },
  // Padrão é 1 MB por Server Action: um .vcf de 1-2 MB (contatos com foto) quebrava antes de chegar no
  // previewFromFile. 3 MB cobre o arquivo de 2 MB (MAX_FILE_BYTES) + o envelope do multipart.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default createNextIntlPlugin("./src/i18n/request.ts")(nextConfig);
