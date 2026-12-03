import Foundation
import Security

// Adresse du serveur et session MemoDoc, rangées dans le trousseau partagé entre l'appli
// et l'extension « Partager » (qui envoie elle-même les fichiers).
enum SharedAuth {
    static let service = "fr.memodoc.famille.partage"

    static var group: String? {
        guard let g = Bundle.main.object(forInfoDictionaryKey: "MemoDocKeychainGroup") as? String,
              !g.isEmpty, !g.hasPrefix("$") else { return nil }
        return g
    }

    private static func base(_ g: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
         kSecAttrAccount as String: "session", kSecAttrAccessGroup as String: g]
    }

    static func save(url: String, token: String) {
        guard let g = group else { return }
        SecItemDelete(base(g) as CFDictionary)
        guard !url.isEmpty, !token.isEmpty,
              let data = try? JSONSerialization.data(withJSONObject: ["url": url, "token": token]) else { return }
        var add = base(g)
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(add as CFDictionary, nil)
    }

    static func load() -> (url: String, token: String)? {
        guard let g = group else { return nil }
        var q = base(g)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data,
              let j = try? JSONSerialization.jsonObject(with: d) as? [String: String],
              let url = j["url"], let token = j["token"], !url.isEmpty, !token.isEmpty else { return nil }
        return (url, token)
    }
}
