import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Não há Mac: o Swift não compila aqui, então o teste confere o texto dos arquivos.
const ler = (p: string) => (existsSync(p) ? readFileSync(p, "utf8").replace(/\r\n/g, "\n") : "");
const APP = "mobile/ios/App/App";
const LOCK = `${APP}/Lock`;
const ARQUIVOS = ["AppLock.swift", "LockPlugin.swift", "LockStore.swift"];
const pbx = ler("mobile/ios/App/App.xcodeproj/project.pbxproj");
const secao = (nome: string) => pbx.split(`/* Begin ${nome} section */`)[1]?.split(`/* End ${nome} section */`)[0] ?? "";
const appLock = ler(`${LOCK}/AppLock.swift`);
const plugin = ler(`${LOCK}/LockPlugin.swift`);

describe("projeto Xcode", () => {
  it("a pasta Lock tem os três arquivos", () => {
    expect(existsSync(LOCK) ? readdirSync(LOCK).sort() : []).toEqual(ARQUIVOS);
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

  it("explica o uso do Face ID", () => {
    expect(ler(`${APP}/Info.plist`)).toMatch(
      /<key>NSFaceIDUsageDescription<\/key>\s*<string>Para confirmar que é você ao abrir o app e antes de cancelar ou excluir\. A Bubbly não recebe seu rosto\.<\/string>/,
    );
  });
});

describe("confirmação", () => {
  it("vale a senha do celular quando a biometria falha", () => {
    expect(appLock).toContain("evaluatePolicy(.deviceOwnerAuthentication,");
    expect(appLock).not.toContain(".deviceOwnerAuthenticationWithBiometrics");
    expect(plugin).not.toContain("evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason");
  });

  it("celular sem senha desliga o bloqueio", () => {
    expect(appLock).toContain("LAError.Code.passcodeNotSet.rawValue");
    expect(appLock).toContain("LockStore.clear()");
  });

  it("carência de 5 minutos num relógio que conta o celular dormindo", () => {
    expect(appLock).toContain("clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)");
    expect(appLock).toContain("300 * 1_000_000_000");
    expect(appLock).not.toMatch(/\bDate\(|CACurrentMediaTime|systemUptime|CLOCK_UPTIME/);
  });

  it("as escolhas ficam em lock_open e lock_actions", () => {
    const store = ler(`${LOCK}/LockStore.swift`);
    expect(store).toContain('"lock_open"');
    expect(store).toContain('"lock_actions"');
  });

  it("nada vai para log", () => {
    for (const nome of ARQUIVOS) expect(ler(`${LOCK}/${nome}`)).not.toMatch(/\b(print|NSLog|os_log|Logger|CAPLog)\b/);
  });
});

describe("plugin", () => {
  it("é registrado pelo controller da cena", () => {
    expect(ler(`${APP}/Siri/MainViewController.swift`)).toContain("bridge?.registerPluginInstance(LockPlugin())");
  });

  it("tem os métodos do LockPlugin do web", () => {
    const tipo = ler("src/features/native/lock.ts").split("export type LockPlugin = {")[1]!.split("\n};")[0]!;
    const doWeb = [...tipo.matchAll(/^ {2}(\w+)\(/gm)].map((m) => m[1]).sort();
    const doSwift = [...plugin.matchAll(/CAPPluginMethod\(name: "(\w+)"/g)].map((m) => m[1]).sort();
    expect(doWeb).toHaveLength(4);
    expect(doSwift).toEqual(doWeb);
    for (const nome of doWeb) expect(plugin).toContain(`@objc func ${nome}(_ call: CAPPluginCall)`);
    expect(plugin).toContain('jsName = "BubblyLock"');
  });

  it("a cena avisa o bloqueio de cada passo", () => {
    const cena = ler(`${APP}/SceneDelegate.swift`);
    for (const passo of ["attach(windowScene)", "didEnterBackground()", "willEnterForeground()", "didBecomeActive()"]) {
      expect(cena).toContain(`AppLock.shared.${passo}`);
    }
  });
});
