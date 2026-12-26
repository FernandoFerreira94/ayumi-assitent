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
        guard let token = call.getString("token"),
              token.range(of: "^bub_[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil else {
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

    /// Só https no mesmo host (e porta) do servidor do app: a chave não pode ir para outro lugar.
    private func trustedBase(_ base: String?) -> String? {
        guard let base = base, let url = URLComponents(string: base), let server = bridge?.config.serverURL,
              url.scheme?.lowercased() == "https",
              let host = url.host?.lowercased(), host == server.host?.lowercased(),
              (url.port ?? 443) == (server.port ?? 443),
              url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
              url.path.isEmpty || url.path == "/" else {
            return nil
        }
        let port = url.port.map { ":\($0)" } ?? ""
        return "https://\(host)\(port)"
    }
}
