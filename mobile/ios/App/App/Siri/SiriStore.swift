import Foundation
import Security

/// Chave da Siri no Keychain: lê com a tela bloqueada e não vai para outro aparelho.
/// A chave nunca vai para log.
enum SiriStore {
    private static let service = "br.app.bubbly.siri"
    private static let linkedFlag = "siri_ligada"

    private struct Link: Codable {
        let token: String
        let owner: String
        let baseUrl: String
    }

    private static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service]
    }

    /// Devolve false se o Keychain recusou: aí nada fica ligado e o app tenta de novo na próxima abertura.
    @discardableResult
    static func save(token: String, owner: String, baseUrl: String) -> Bool {
        guard let data = try? JSONEncoder().encode(Link(token: token, owner: owner, baseUrl: baseUrl)) else {
            return false
        }
        SecItemDelete(query as CFDictionary)
        var item = query
        item[kSecValueData as String] = data
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else { return false }
        UserDefaults.standard.set(true, forKey: linkedFlag)
        return true
    }

    static func read() -> (token: String, owner: String, baseUrl: String)? {
        // O Keychain sobrevive à desinstalação e o UserDefaults não: sem a marca, a chave é de outra instalação
        guard UserDefaults.standard.bool(forKey: linkedFlag) else {
            SecItemDelete(query as CFDictionary)
            return nil
        }
        guard let link = stored() else { return nil }
        return (link.token, link.owner, link.baseUrl)
    }

    /// Devolve a chave que havia, ou nil.
    static func clear() -> String? {
        let token = stored()?.token
        SecItemDelete(query as CFDictionary)
        UserDefaults.standard.removeObject(forKey: linkedFlag)
        return token
    }

    private static func stored() -> Link? {
        var search = query
        search[kSecReturnData as String] = true
        search[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(search as CFDictionary, &result) == errSecSuccess, let data = result as? Data else {
            return nil
        }
        return try? JSONDecoder().decode(Link.self, from: data)
    }
}
