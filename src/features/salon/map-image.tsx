import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

const ROXO = "#6D4AFF";

/** Quicksand da marca (OFL), lida uma vez por processo. */
let fonts: Promise<{ name: string; data: Buffer; weight: 500 | 700 }[]> | null = null;
const loadFonts = () =>
  (fonts ??= Promise.all(
    ([500, 700] as const).map(async (weight) => ({
      name: "Quicksand",
      weight,
      data: await readFile(join(process.cwd(), "public/fonts", `quicksand-${weight}.ttf`)),
    })),
  ));

/**
 * Mapa de verdade do endereço (Google Maps Static API, 1200x630, pino roxo). A chave fica só no servidor: a cliente
 * e o WhatsApp recebem a imagem pela nossa rota. null sem chave ou se o Google falhar (vale o cartão abaixo).
 */
export async function googleStaticMap(address: string, env = process.env, fetchImpl: typeof fetch = fetch) {
  const key = env.GOOGLE_MAPS_STATIC_KEY?.trim();
  if (!key) return null;
  const hit = mapCache.get(address);
  if (hit && hit.until > Date.now()) return hit.png;
  const q = new URLSearchParams({
    size: "600x315",
    scale: "2",
    zoom: "16",
    language: "pt-BR",
    region: "br",
    markers: `color:0x6D4AFF|${address}`,
    key,
  });
  try {
    const res = await fetchImpl(`https://maps.googleapis.com/maps/api/staticmap?${q}`, {
      signal: AbortSignal.timeout(5_000),
    });
    // Endereço que o Google não acha também volta 200 (mapa sem pino); erro de chave/cota volta 4xx
    if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) return null;
    const png = Buffer.from(await res.arrayBuffer());
    if (mapCache.size >= 200) mapCache.delete(mapCache.keys().next().value!);
    mapCache.set(address, { png, until: Date.now() + 86_400_000 });
    return png;
  } catch {
    return null;
  }
}

/** Uma chamada ao Google por endereço por dia em cada processo (cada envio com link pede a prévia de novo). */
const mapCache = new Map<string, { png: Buffer; until: number }>();

/** Cartão de reserva (1200x630) do link {mapa}, sem chave do Google: pino, nome e endereço do estúdio. */
export async function studioMapImage(info: { name: string; address: string }, headers: Record<string, string> = {}) {
  const long = info.address.length > 70;
  const loaded = await loadFonts().catch(() => {
    fonts = null; // sem a fonte a prévia sai com a padrão, e tenta de novo na próxima
    return [];
  });
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        padding: "0 80px",
        gap: 64,
        background: "linear-gradient(135deg, #F5F1FF 0%, #FFFFFF 60%, #FFEFF5 100%)",
        color: "#2A1F5C",
        fontFamily: "Quicksand",
        fontWeight: 500,
      }}
    >
      <div
        style={{
          width: 260,
          height: 260,
          flexShrink: 0,
          borderRadius: 72,
          background: "#EDE7FF",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: "0 24px 60px rgba(109, 74, 255, 0.18)",
        }}
      >
        <svg width="140" height="140" viewBox="0 0 24 24" fill={ROXO}>
          <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
        </svg>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 30, fontWeight: 700, color: ROXO, letterSpacing: 1 }}>COMO CHEGAR</div>
        <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.1, marginTop: 12 }}>{info.name || "Estúdio"}</div>
        <div style={{ fontSize: long ? 32 : 38, lineHeight: 1.35, color: "#5B5480", marginTop: 20 }}>
          {info.address}
        </div>
        <div
          style={{
            display: "flex",
            alignSelf: "flex-start",
            marginTop: 36,
            background: ROXO,
            color: "#FFFFFF",
            fontSize: 30,
            fontWeight: 700,
            padding: "16px 36px",
            borderRadius: 999,
          }}
        >
          Toque para abrir no mapa
        </div>
      </div>
    </div>,
    { width: 1200, height: 630, headers, fonts: loaded },
  );
}
