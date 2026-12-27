import Foundation

/// As duas escolhas deste aparelho. Somem com a desinstalação.
enum LockStore {
    private static let openKey = "lock_open"
    private static let actionsKey = "lock_actions"

    static var open: Bool { UserDefaults.standard.bool(forKey: openKey) }
    static var actions: Bool { UserDefaults.standard.bool(forKey: actionsKey) }

    static func save(open: Bool, actions: Bool) {
        UserDefaults.standard.set(open, forKey: openKey)
        UserDefaults.standard.set(actions, forKey: actionsKey)
    }

    static func clear() {
        UserDefaults.standard.removeObject(forKey: openKey)
        UserDefaults.standard.removeObject(forKey: actionsKey)
    }
}
