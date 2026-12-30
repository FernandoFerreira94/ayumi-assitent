import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Não há Mac: o Swift não compila aqui, então o teste confere o texto dos arquivos.
const ler = (p: string) => (existsSync(p) ? readFileSync(p, "utf8").replace(/\r\n/g, "\n") : "");
const APP = "mobile/ios/App/App";
const SIRI = `${APP}/Siri`;
const ARQUIVOS = [
  "BubblyIntents.swift",
  "BubblyShortcuts.swift",
  "MainViewController.swift",
  "SiriClient.swift",
  "SiriPlugin.swift",
  "SiriStore.swift",
];
const pbx = ler("mobile/ios/App/App.xcodeproj/project.pbxproj");
const secao = (nome: string) => pbx.split(`/* Begin ${nome} section */`)[1]?.split(`/* End ${nome} section */`)[0] ?? "";

describe("projeto Xcode", () => {
  it("a pasta Siri tem os seis arquivos", () => {
    expect(existsSync(SIRI) ? readdirSync(SIRI).sort() : []).toEqual(ARQUIVOS);
  });

  it.each(ARQUIVOS)("%s está no projeto e é compilado", (nome) => {
    const ref = new RegExp(`([0-9A-F]{24}) /\\* ${nome} \\*/ = \\{isa = PBXFileReference;`).exec(secao("PBXFileReference"));
    expect(ref, "PBXFileReference").not.toBeNull();
    const build = new RegExp(
      `([0-9A-F]{24}) /\\* ${nome} in Sources \\*/ = \\{isa = PBXBuildFile; fileRef = ${ref![1]} `,
    ).exec(secao("PBXBuildFile"));
    expect(build, "PBXBuildFile").not.toBeNull();
    expect(secao("PBXSourcesBuildPhase")).toContain(`${build![1]} /* ${nome} in Sources */`);
    expect(secao("PBXGroup")).toContain(`${ref![1]} /* ${nome} */`);
  });

  it("os ids não se repetem e o iOS 15 continua", () => {
    const ids = [...pbx.matchAll(/^\t\t([0-9A-F]{24}) .*= \{/gm)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    const alvos = [...pbx.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([\d.]+);/g)].map((m) => m[1]);
    expect(new Set(alvos)).toEqual(new Set(["15.0"]));
  });

  it("a região de desenvolvimento é pt-BR, com os nomes alternativos do app", () => {
    const plist = ler(`${APP}/Info.plist`);
    expect(plist).toMatch(/<key>CFBundleDevelopmentRegion<\/key>\s*<string>pt-BR<\/string>/);
    expect(pbx).toContain('developmentRegion = "pt-BR";');
    expect(pbx).toMatch(/knownRegions = \(\s*"pt-BR",\s*Base,\s*\);/);
    for (const [nome, som] of [["Bubbly", "bâbli"], ["Bubli", "bubli"]]) {
      expect(plist).toMatch(
        new RegExp(
          `<key>INAlternativeAppName</key>\\s*<string>${nome}</string>\\s*<key>INAlternativeAppNamePronunciationHint</key>\\s*<string>${som}</string>`,
        ),
      );
    }
    expect(plist).toContain("<key>INAlternativeAppNames</key>");
  });

  it("a cena usa o controller que registra o plugin", () => {
    expect(ler(`${APP}/SceneDelegate.swift`)).toContain("window?.rootViewController = MainViewController()");
    expect(ler(`${SIRI}/MainViewController.swift`)).toContain("bridge?.registerPluginInstance(SiriPlugin())");
  });
});

describe("manifesto de privacidade", () => {
  it("declara o UserDefaults (CA92.1), sem rastreamento", () => {
    const manifesto = ler(`${APP}/PrivacyInfo.xcprivacy`);
    expect(manifesto).toMatch(
      /<key>NSPrivacyAccessedAPIType<\/key>\s*<string>NSPrivacyAccessedAPICategoryUserDefaults<\/string>\s*<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>\s*<string>CA92\.1<\/string>/,
    );
    expect(manifesto).toMatch(/<key>NSPrivacyTracking<\/key>\s*<false\/>/);
  });

  it("vai dentro do app (grupo App e Resources)", () => {
    const nome = "PrivacyInfo.xcprivacy";
    const ref = /([0-9A-F]{24}) \/\* PrivacyInfo\.xcprivacy \*\/ = \{isa = PBXFileReference;/.exec(secao("PBXFileReference"));
    expect(ref).not.toBeNull();
    const build = new RegExp(
      `([0-9A-F]{24}) /\\* ${nome} in Resources \\*/ = \\{isa = PBXBuildFile; fileRef = ${ref![1]} `,
    ).exec(secao("PBXBuildFile"));
    expect(build).not.toBeNull();
    expect(secao("PBXResourcesBuildPhase")).toContain(`${build![1]} /* ${nome} in Resources */`);
    expect(secao("PBXGroup")).toContain(`${ref![1]} /* ${nome} */`);
  });
});

describe("comandos de voz", () => {
  const intents = ler(`${SIRI}/BubblyIntents.swift`);
  const atalhos = ler(`${SIRI}/BubblyShortcuts.swift`);

  it("oito atalhos, e toda frase leva o nome do app", () => {
    expect(atalhos.match(/AppShortcut\(/g)).toHaveLength(8);
    const listas = [...atalhos.matchAll(/phrases: \[([\s\S]*?)\]/g)].map((m) => m[1]!);
    expect(listas).toHaveLength(8);
    const frases = listas.flatMap((l) => [...l.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]!));
    expect(frases).toHaveLength(17);
    for (const f of frases) expect(f).toContain("\\(.applicationName)");
  });

  it("os sete comandos são os da rota", () => {
    const rota = ler("src/features/siri/server.ts").split("const COMMANDS: Record<string, Command> = {")[1]!.split("\n};")[0]!;
    const aceitos = [...rota.matchAll(/^ {2}"?([a-z-]+)"?[,:]/gm)].map((m) => m[1]).sort();
    const usados = [...intents.matchAll(/SiriClient\.fala\("([a-z-]+)"\)/g)].map((m) => m[1]).sort();
    expect(aceitos).toHaveLength(7);
    expect(usados).toEqual(aceitos);
  });

  it("só o resumo e o novo agendamento pedem o celular desbloqueado", () => {
    // O resumo fala dinheiro: desbloquear o Watch ou outro aparelho não basta, tem que ser este
    expect(intents).toMatch(/struct ResumoIntent[\s\S]*?authenticationPolicy[^\n]*\.requiresLocalDeviceAuthentication/);
    const blocos = intents.split(/\nstruct /).slice(1);
    expect(blocos).toHaveLength(8);
    const travados = blocos
      .filter((b) => /authenticationPolicy[^\n]*\.requires(LocalDevice)?Authentication/.test(b))
      .map((b) => b.split(":")[0]);
    expect(travados).toEqual(["ResumoIntent", "NovoAgendamentoIntent"]);
    expect(intents.match(/authenticationPolicy[^\n]*\.alwaysAllowed/g)).toHaveLength(6);
    expect(intents).toContain('"br.app.bubbly://novo"');
  });
});

describe("chave no aparelho", () => {
  it("fica no Keychain só deste aparelho e some com a reinstalação", () => {
    const store = ler(`${SIRI}/SiriStore.swift`);
    expect(store).toContain("kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly");
    expect(store).toContain('"br.app.bubbly.siri"');
    expect(store).toContain('"siri_ligada"');
  });

  it("sem vínculo não apaga a chave (falha passageira do Keychain)", () => {
    const semVinculo = ler(`${SIRI}/SiriClient.swift`).split("guard let link = SiriStore.read() else {")[1]!.split("}")[0]!;
    expect(semVinculo).toContain("return signIn");
    expect(semVinculo).not.toContain("clear");
  });

  it("não vai para log nem segue redirecionamento", () => {
    for (const nome of ARQUIVOS) expect(ler(`${SIRI}/${nome}`)).not.toMatch(/\b(print|NSLog|os_log|Logger|CAPLog)\b/);
    const client = ler(`${SIRI}/SiriClient.swift`);
    expect(client).toContain("delegate: NoRedirect()");
    const semRedirecionar = ler(`${APP}/Shared/NoRedirect.swift`);
    expect(semRedirecionar).toContain("willPerformHTTPRedirection");
    expect(semRedirecionar).toContain("completionHandler(nil)");
    expect(client).not.toContain("livre");
  });
});

describe("ios-check no Codemagic", () => {
  it("só compila: sem assinatura, envio ou disparo automático", () => {
    const bloco = ler("codemagic.yaml").split("\n  ios-check:\n")[1]?.split(/\n {2}(?=\S)/)[0] ?? "";
    expect(bloco).toContain("CODE_SIGNING_ALLOWED=NO");
    expect(bloco).toContain("max_build_duration: 20");
    expect(bloco).not.toMatch(/publishing|ios_signing|integrations|triggering|app-store-connect/);
  });
});
