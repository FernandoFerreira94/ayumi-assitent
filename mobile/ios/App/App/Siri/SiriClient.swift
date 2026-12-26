import Foundation

/// Pede ao servidor a frase de um comando. Nunca registra a chave nem a resposta (que leva nomes).
enum SiriClient {
    private static let signIn = "Abra o Bubbly e entre na sua conta para eu ver sua agenda."
    // Qualquer falha cai aqui: a Siri nunca pode dar a entender que não há nada marcado
    private static let failed = "Não consegui ver sua agenda agora. Tenta de novo em instantes."

    private struct Body: Decodable {
        let fala: String
    }

    /// Sem redirecionamento, para a chave não seguir para outro host: a resposta 3xx vira falha.
    private final class NoRedirect: NSObject, URLSessionTaskDelegate {
        func urlSession(
            _ session: URLSession,
            task: URLSessionTask,
            willPerformHTTPRedirection response: HTTPURLResponse,
            newRequest request: URLRequest,
            completionHandler: @escaping (URLRequest?) -> Void
        ) {
            completionHandler(nil)
        }
    }

    static func fala(_ comando: String) async -> String {
        // Sem apagar aqui: read() já limpa a sobra de outra instalação, e uma falha passageira do Keychain não pode
        // derrubar uma chave boa
        guard let link = SiriStore.read() else { return signIn }
        guard let url = URL(string: "\(link.baseUrl)/api/v1/siri/\(comando)") else { return failed }

        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 8
        config.timeoutIntervalForResource = 8
        let session = URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }

        var request = URLRequest(url: url)
        request.setValue("Bearer \(link.token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Accept")

        do {
            let (data, response) = try await session.data(for: request)
            switch (response as? HTTPURLResponse)?.statusCode {
            case 401:
                // Só apaga a chave recusada: o app pode ter ligado outra enquanto a resposta vinha
                if SiriStore.read()?.token == link.token { _ = SiriStore.clear() }
                return signIn
            case 200, 429:
                let fala = try JSONDecoder().decode(Body.self, from: data).fala
                return fala.isEmpty ? failed : fala
            default:
                return failed
            }
        } catch {
            return failed
        }
    }
}
