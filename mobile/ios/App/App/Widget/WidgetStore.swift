import Foundation
import Security

/// Chave do widget no Keychain compartilhado: o app grava, a extensão lê (com a tela bloqueada também).
/// Não vai para outro aparelho e nunca vai para log.
enum WidgetStore {
    struct Link: Codable {
        let token: String
        let owner: String
        let baseUrl: String
    }

    private static let service = "br.app.bubbly.widget"

    private static var query: [String: Any] {
        var query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service]
        // "<time da Apple>.br.app.bubbly.shared", preenchido na assinatura (Info.plist dos dois alvos)
        if let group = Bundle.main.object(forInfoDictionaryKey: "BubblyKeychainGroup") as? String {
            query[kSecAttrAccessGroup as String] = group
        }
        return query
    }

    /// Devolve false se o Keychain recusou: aí nada fica ligado e o app tenta de novo depois.
    static func save(_ link: Link) -> Bool {
        guard let data = try? JSONEncoder().encode(link) else { return false }
        SecItemDelete(query as CFDictionary)
        var item = query
        item[kSecValueData as String] = data
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }

    static func read() -> Link? {
        var search = query
        search[kSecReturnData as String] = true
        search[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(search as CFDictionary, &result) == errSecSuccess, let data = result as? Data else {
            return nil
        }
        return try? JSONDecoder().decode(Link.self, from: data)
    }

    static func clear() {
        SecItemDelete(query as CFDictionary)
    }
}
