import Capacitor

extension CAPPlugin {
    /// Só https no mesmo host (e porta) do servidor do app: a chave não pode ir para outro lugar.
    func trustedBase(_ base: String?) -> String? {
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

    /// Chave de aparelho no formato que o servidor emite.
    func deviceToken(_ token: String?) -> String? {
        guard let token = token,
              token.range(of: "^bub_[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil else { return nil }
        return token
    }
}
