import Capacitor

/// Contrato de src/features/native/widget-core.ts: status, link e unlink.
@objc(SiriPlugin)
public class SiriPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SiriPlugin"
    public let jsName = "BubblySiri"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "link", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unlink", returnType: CAPPluginReturnPromise)
    ]

    @objc func status(_ call: CAPPluginCall) {
        if let link = SiriStore.read() {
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
        guard SiriStore.save(token: token, owner: owner, baseUrl: base) else {
            call.reject("não foi possível guardar a chave")
            return
        }
        call.resolve()
    }

    @objc func unlink(_ call: CAPPluginCall) {
        if let token = SiriStore.clear() {
            call.resolve(["token": token])
        } else {
            call.resolve([:])
        }
    }
}
