import Foundation
import Security

// Adresse du serveur et session MemoDoc, rangées dans le trousseau partagé entre l'appli
// et l'extension « Partager » (qui envoie elle-même les fichiers).
enum SharedAuth {
    static let service = "fr.memodoc.famille.partage"

    static let suffix = "fr.memodoc.famille.shared"

    // Groupe du trousseau partagé : « IDENTIFIANTÉQUIPE.fr.memodoc.famille.shared ».
    // L'identifiant d'équipe se lit sur le téléphone (il n'est pas toujours rempli dans Info.plist).
    static var group: String? {
        if let g = Bundle.main.object(forInfoDictionaryKey: "MemoDocKeychainGroup") as? String,
           g.hasSuffix(suffix), !g.hasPrefix("$"), !g.hasPrefix("."), g.count > suffix.count + 1 {
            return g
        }
        guard let team = teamPrefix() else { return nil }
        return "\(team).\(suffix)"
    }

    // Petite astuce classique : un élément sans groupe prend le groupe par défaut de l'appli, qui commence par l'identifiant d'équipe.
    private static func teamPrefix() -> String? {
        let probe: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                    kSecAttrService as String: "fr.memodoc.famille.sonde", kSecAttrAccount as String: "sonde"]
        var q = probe
        q[kSecReturnAttributes as String] = true
        var out: AnyObject?
        var st = SecItemCopyMatching(q as CFDictionary, &out)
        if st == errSecItemNotFound {
            var add = probe
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
            add[kSecReturnAttributes as String] = true
            st = SecItemAdd(add as CFDictionary, &out)
        }
        guard st == errSecSuccess, let attrs = out as? [String: Any],
              let g = attrs[kSecAttrAccessGroup as String] as? String,
              let team = g.split(separator: ".").first, !team.isEmpty else { return nil }
        return String(team)
    }

    private static func base(_ g: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
         kSecAttrAccount as String: "session", kSecAttrAccessGroup as String: g]
    }

    /// Renvoie un petit état lisible (pour le diagnostic) : groupe utilisé et code du trousseau.
    @discardableResult
    static func save(url: String, token: String) -> String {
        guard let g = group else { return "groupe introuvable" }
        SecItemDelete(base(g) as CFDictionary)
        guard !url.isEmpty, !token.isEmpty,
              let data = try? JSONSerialization.data(withJSONObject: ["url": url, "token": token]) else { return "effacé (\(g))" }
        var add = base(g)
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        let st = SecItemAdd(add as CFDictionary, nil)
        return "groupe=\(g) ajout=\(st) relu=\(load() != nil)"
    }

    /// Pourquoi la lecture échoue (pour le message de l'extension).
    static func why() -> String {
        guard let g = group else { return "groupe introuvable" }
        var q = base(g)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        return "\(g) : \(SecItemCopyMatching(q as CFDictionary, &out))"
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
