import Capacitor
import WidgetKit

/// Contrato de src/features/native/widget-core.ts, o mesmo do Android: status, link e unlink.
@objc(WidgetPlugin)
public class WidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WidgetPlugin"
    public let jsName = "BubblyWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "link", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unlink", returnType: CAPPluginReturnPromise)
    ]

    private static let linkedFlag = "widget_ligado"

    override public func load() {
        // O Keychain sobrevive à desinstalação e o UserDefaults não: sem a marca, a chave é de outra instalação
        if !UserDefaults.standard.bool(forKey: Self.linkedFlag) { WidgetStore.clear() }
    }

    /// Marcou algo e saiu do app: o widget busca a agenda nova.
    static func refresh() {
        WidgetCenter.shared.reloadAllTimelines()
    }

    @objc func status(_ call: CAPPluginCall) {
        if let link = WidgetStore.read() {
            call.resolve(["owner": link.owner])
        } else {
            call.resolve(["owner": NSNull()])
        }
    }

    @objc func link(_ call: CAPPluginCall) {
        guard let token = deviceToken(call.getString("token")) else {
            call.reject("token inválido")
            return
        }
        guard let owner = call.getString("owner"), !owner.isEmpty else {
            call.reject("owner inválido")
            return
        }
        guard let base = trustedBase(call.getString("baseUrl")) else {
            call.reject("baseUrl inválida")
            return
        }
        guard WidgetStore.save(.init(token: token, owner: owner, baseUrl: base)) else {
            call.reject("não foi possível guardar a chave")
            return
        }
        UserDefaults.standard.set(true, forKey: Self.linkedFlag)
        Self.refresh()
        call.resolve()
    }

    @objc func unlink(_ call: CAPPluginCall) {
        let token = WidgetStore.read()?.token
        WidgetStore.clear()
        UserDefaults.standard.removeObject(forKey: Self.linkedFlag)
        Self.refresh()
        call.resolve(token.map { ["token": $0] } ?? [:])
    }
}
