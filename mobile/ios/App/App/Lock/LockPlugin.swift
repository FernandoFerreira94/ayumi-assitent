import Capacitor
import LocalAuthentication

/// Contrato de src/features/native/lock.ts. Os métodos chegam fora da thread principal.
@objc(LockPlugin)
public class LockPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LockPlugin"
    public let jsName = "BubblyLock"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setOptions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "confirm", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reset", returnType: CAPPluginReturnPromise)
    ]

    @objc func status(_ call: CAPPluginCall) {
        Task { @MainActor in
            let lock = AppLock.shared
            lock.dropIfInsecure()
            call.resolve([
                "available": lock.secure(),
                "kind": LockPlugin.kind(),
                "open": LockStore.open,
                "actions": LockStore.actions
            ])
        }
    }

    @objc func setOptions(_ call: CAPPluginCall) {
        guard let open = call.getBool("open"), let actions = call.getBool("actions") else {
            call.reject("opções inválidas")
            return
        }
        Task { @MainActor in
            let lock = AppLock.shared
            lock.dropIfInsecure()
            // Sem senha no celular não há como ligar; desligar já aconteceu.
            guard lock.secure() else {
                call.resolve(["ok": !open && !actions])
                return
            }
            lock.authenticate(reason: AppLock.optionsReason) { confirmed in
                let saved = confirmed && lock.secure()
                if saved { LockStore.save(open: open, actions: actions) }
                call.resolve(["ok": saved])
            }
        }
    }

    @objc func confirm(_ call: CAPPluginCall) {
        let reason = call.getString("reason") ?? ""
        Task { @MainActor in
            let lock = AppLock.shared
            lock.dropIfInsecure()
            guard LockStore.actions else {
                call.resolve(["ok": true])
                return
            }
            lock.authenticate(reason: reason) { confirmed in call.resolve(["ok": confirmed]) }
        }
    }

    @objc func reset(_ call: CAPPluginCall) {
        Task { @MainActor in
            LockStore.clear()
            call.resolve()
        }
    }

    /// Só para o nome na tela: quem confirma é o AppLock, com a senha de reserva. Sem biometria cadastrada ou
    /// com o Face ID negado, o aparelho ainda informa o sensor, por isso a resposta do canEvaluatePolicy vale.
    private static func kind() -> String {
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) else { return "generic" }
        switch context.biometryType {
        case .faceID: return "face"
        case .touchID: return "touch"
        default: return "generic"
        }
    }
}
