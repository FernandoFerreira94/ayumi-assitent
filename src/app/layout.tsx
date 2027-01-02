import type { Metadata, Viewport } from "next";
import { Quicksand, Nunito } from "next/font/google";
import { mascotGate } from "@/components/brand/mascots";
import { Splash, splashGate } from "@/components/brand/Splash";
import { passagemGate } from "@/components/entrada/PassagemEntrada";
import { AutoUpdate } from "@/components/nav/AutoUpdate";
import { AppToaster } from "@/components/feedback/toast";
import { STARTUP_IMAGES } from "@/lib/startup-images";
import { ServiceWorkerRegister } from "@/components/nav/ServiceWorkerRegister";
import { KeyboardWatcher } from "@/components/system/KeyboardWatcher";
import { NativeBridge } from "@/features/native/NativeBridge";
import { StoreUpdateNotice } from "@/features/native/StoreUpdateNotice";
import { SHARE_DESCRIPTION, shareMeta, siteUrl } from "@/lib/share-meta";
import { duetGate } from "@/features/duet/aparelho";
import { segmentGate } from "@/lib/segment-device";
import { BaseMessages } from "@/i18n/ClientMessages";
import { langGate } from "@/i18n/locales";
import "./globals.css";
import "@/components/brand/mascot-themes.css";

const quicksand = Quicksand({ variable: "--font-quicksand", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
// Só para o nome "bubbly" (logo: Nunito bem grossa)
const brand = Nunito({ variable: "--font-brand-face", subsets: ["latin"], weight: "900" });

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: { default: "bubbly", template: "%s · bubbly" },
  description: "Agenda, clientes e lembretes do seu estabelecimento.",
  appleWebApp: {
    capable: true,
    title: "bubbly",
    // "default", não "black-translucent": no iOS 26 o translucent faz o sistema pintar um desfoque (scroll pocket)
    // por cima do topo, o que deixava a faixa clara e embaçada. Com "default" o sistema pinta a barra de status
    // com a cor do elemento fixo opaco do topo (.status-fill), roxo primário sólido.
    statusBarStyle: "default",
    startupImage: STARTUP_IMAGES.map(({ url, media }) => ({ url, media })),
  },
  formatDetection: { telephone: false },
  // Prévia ao mandar o link no WhatsApp/Instagram
  ...shareMeta("bubbly · agenda do seu estabelecimento", SHARE_DESCRIPTION),
  // O Next só emite mobile-web-app-capable; o iOS só aplica o estilo da barra de status com a versão da Apple
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  themeColor: "#6D4AFF",
  colorScheme: "light",
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: o script do splash marca data-splash no <html> antes de o React hidratar
    <html
      lang="pt-BR"
      className={`${quicksand.variable} ${brand.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: splashGate }} />
        {/* Idioma da pessoa no <html> antes da pintura */}
        <script dangerouslySetInnerHTML={{ __html: langGate }} />
        {/* Cores do mascote escolhido já na primeira pintura (o servidor confirma depois, em MascotSync) */}
        <script dangerouslySetInnerHTML={{ __html: mascotGate }} />
        {/* Aparelho de barbearia: ícone e manifesto do Topete ao instalar */}
        <script dangerouslySetInnerHTML={{ __html: segmentGate }} />
        {/* Casca do Duet já na primeira pintura, no aparelho de quem tem a chave (o servidor confirma em DuetSync) */}
        <script dangerouslySetInnerHTML={{ __html: duetGate }} />
        {/* Do login ao primeiro acesso o mascote anda de uma página à outra */}
        <script dangerouslySetInnerHTML={{ __html: passagemGate }} />
      </head>
      <body className="min-h-full">
        <div className="status-fill" aria-hidden="true" />
        <Splash />
        <BaseMessages>
          {children}
          <AutoUpdate />
          <AppToaster />
          <ServiceWorkerRegister />
          <KeyboardWatcher />
          <NativeBridge />
          <StoreUpdateNotice />
        </BaseMessages>
      </body>
    </html>
  );
}
