import Foundation

/// Busca a agenda e decide o que fazer com a resposta. A chave e os nomes nunca vão para log.
enum WidgetClient {
    enum Outcome { case save, unlink, keep }

    private static let maxBytes = 256 * 1024
    private static let cacheKey = "agenda"

    private struct Cached: Codable {
        let owner: String
        let body: Data
    }

    private struct Refusal: Decodable {
        let erro: String
    }

    /// 200 com agenda válida grava; 401 "desligado" desfaz o vínculo. Todo o resto (HTML de Wi-Fi com 200, 401 sem o
    /// JSON do servidor, redirecionamento, 429, 5xx) mantém a última agenda.
    static func decide(status: Int, body: Data) -> Outcome {
        guard body.count <= maxBytes else { return .keep }
        if status == 200 { return WidgetAgenda.parse(body) == nil ? .keep : .save }
        if status == 401, (try? JSONDecoder().decode(Refusal.self, from: body))?.erro == "desligado" { return .unlink }
        return .keep
    }

    /// Última agenda guardada, só se for da conta ligada agora.
    static func cached(owner: String, in defaults: UserDefaults = .standard) -> WidgetAgenda? {
        guard let data = defaults.data(forKey: cacheKey),
              let cached = try? JSONDecoder().decode(Cached.self, from: data), cached.owner == owner else { return nil }
        return WidgetAgenda.parse(cached.body)
    }

    static func remember(_ body: Data, owner: String, in defaults: UserDefaults = .standard) {
        defaults.set(try? JSONEncoder().encode(Cached(owner: owner, body: body)), forKey: cacheKey)
    }

    static func forget(in defaults: UserDefaults = .standard) {
        defaults.removeObject(forKey: cacheKey)
    }

    /// Agenda atual. `linked` false = sem conta neste aparelho.
    static func load() async -> (linked: Bool, agenda: WidgetAgenda?) {
        guard let link = WidgetStore.read() else {
            forget()
            return (false, nil)
        }
        if let (status, body) = await fetch(link) {
            // A conta pode ter saído ou mudado enquanto a resposta vinha: ela não vale mais
            guard let current = WidgetStore.read(), current.token == link.token else {
                forget()
                return (false, nil)
            }
            switch decide(status: status, body: body) {
            case .save:
                remember(body, owner: link.owner)
            case .unlink:
                WidgetStore.clear()
                forget()
                return (false, nil)
            case .keep:
                break
            }
        }
        return (true, cached(owner: link.owner))
    }

    private static func fetch(_ link: WidgetStore.Link) async -> (Int, Data)? {
        guard let url = URL(string: "\(link.baseUrl)/api/v1/widget/agenda") else { return nil }
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 10
        config.timeoutIntervalForResource = 10
        let session = URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }

        var request = URLRequest(url: url)
        request.setValue("Bearer \(link.token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        guard let (body, response) = try? await session.data(for: request),
              let status = (response as? HTTPURLResponse)?.statusCode else { return nil }
        return (status, body)
    }
}
