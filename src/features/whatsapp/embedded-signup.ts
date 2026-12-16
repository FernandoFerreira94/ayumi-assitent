/** Embedded Signup da Meta no navegador: carrega o SDK e junta o `code` do login com os ids que a janela manda. */

export type SignupConfig = { appId: string; configId: string; solutionId: string | null; graphVersion: string };
export type SignupResult = { code: string; wabaId: string; phoneNumberId?: string };

type FacebookSdk = {
  init(options: Record<string, unknown>): void;
  login(cb: (r: { authResponse?: { code?: string } | null }) => void, options: Record<string, unknown>): void;
};

declare global {
  interface Window {
    FB?: FacebookSdk;
    fbAsyncInit?: () => void;
  }
}

const SDK_URL = "https://connect.facebook.net/en_US/sdk.js";
/** Quanto esperar pela metade que falta (code ou evento) depois que a primeira chegou. */
const PAIR_TIMEOUT_MS = 5000;
const SUCCESS = new Set(["FINISH", "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING"]);
const ABORT = new Set(["CANCEL", "ERROR"]);

let sdk: Promise<void> | null = null;

export function loadMetaSdk(cfg: SignupConfig): Promise<void> {
  sdk ??= new Promise((resolve, reject) => {
    window.fbAsyncInit = () => {
      window.FB!.init({ appId: cfg.appId, autoLogAppEvents: false, xfbml: false, version: cfg.graphVersion });
      resolve();
    };
    const script = document.createElement("script");
    script.src = SDK_URL;
    script.async = true;
    script.crossOrigin = "anonymous";
    script.onerror = () => {
      // Permite tentar de novo (rede caiu, bloqueador de anúncio)
      sdk = null;
      script.remove();
      reject(new Error("meta_sdk_load"));
    };
    document.head.appendChild(script);
  });
  return sdk;
}

// `endsWith("facebook.com")` da documentação aceitaria evilfacebook.com
function isFacebook(origin: string): boolean {
  try {
    const { protocol, hostname } = new URL(origin);
    return protocol === "https:" && (hostname === "facebook.com" || hostname.endsWith(".facebook.com"));
  } catch {
    return false;
  }
}

function parseSignupEvent(data: unknown): { event?: string; data?: { waba_id?: string; phone_number_id?: string } } | null {
  if (typeof data !== "string") return null;
  try {
    const msg = JSON.parse(data);
    return msg?.type === "WA_EMBEDDED_SIGNUP" ? msg : null;
  } catch {
    return null;
  }
}

/**
 * Abre a janela da Meta; null = a dona não terminou. Precisa ser chamada direto no clique (sem `await` antes),
 * senão o navegador bloqueia a janela.
 */
export function openEmbeddedSignup(cfg: SignupConfig): Promise<SignupResult | null> {
  const fb = window.FB;
  if (!fb) return Promise.resolve(null);
  return new Promise((resolve) => {
    let code: string | null = null;
    let ids: Omit<SignupResult, "code"> | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const done = (result: SignupResult | null) => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      resolve(result);
    };
    const pair = () => {
      if (code && ids) done({ code, ...ids });
      else timer ??= setTimeout(() => done(null), PAIR_TIMEOUT_MS);
    };
    function onMessage(e: MessageEvent) {
      if (!isFacebook(e.origin)) return;
      const msg = parseSignupEvent(e.data);
      if (!msg?.event) return;
      if (ABORT.has(msg.event)) return done(null);
      if (!SUCCESS.has(msg.event) || !msg.data?.waba_id) return;
      ids = { wabaId: msg.data.waba_id, phoneNumberId: msg.data.phone_number_id };
      pair();
    }

    window.addEventListener("message", onMessage);
    fb.login(
      (r) => {
        code = r.authResponse?.code ?? null;
        if (code) pair();
        else done(null);
      },
      {
        config_id: cfg.configId,
        response_type: "code",
        override_default_response_type: true,
        extras: {
          setup: cfg.solutionId ? { solutionID: cfg.solutionId } : {},
          featureType: "whatsapp_business_app_onboarding",
          sessionInfoVersion: "3",
        },
      },
    );
  });
}
