import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Toast só pelo notify (src/components/feedback/toast.tsx): é ele que põe a Bolha certa em cada tipo
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/components/feedback/toast.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: [{ name: "sonner", message: "Use notify de @/components/feedback/toast." }] },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Skills versionadas (scripts de terceiros em CommonJS), não são código do app
    ".claude/**",
    // Casca nativa (Capacitor): projeto Android/iOS gerado, com dependências próprias
    "mobile/**",
    // Bibliotecas minificadas de terceiros do site estático (GSAP, Lenis)
    "site/public/js/*.min.js",
    // Gerado e minificado por scripts/site-vidro.mjs
    "site/public/js/vidro.js",
    // Liquid Glass UI (MIT), cópia do webcode-design: não se edita
    "src/components/liquid-glass/**",
    // Motor 3D gerado por scripts/site-3d.mjs
    "site/public/js/m3.js",
  ]),
]);

export default eslintConfig;
