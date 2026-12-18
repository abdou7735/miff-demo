import Foundation
import Capacitor

// Fichiers reçus par « Partager » (déposés par l'extension MemoDoc dans le dossier partagé).
@objc(ShareInboxPlugin)
public class ShareInboxPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShareInboxPlugin"
    public let jsName = "ShareInbox"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setAuth", returnType: CAPPluginReturnPromise),
    ]
    static let group = "group.fr.memodoc.famille"

    // L'appli donne à l'extension « Partager » l'adresse du serveur et la session (vide = déconnecté).
    @objc func setAuth(_ call: CAPPluginCall) {
        let state = SharedAuth.save(url: call.getString("url") ?? "", token: call.getString("token") ?? "")
        call.resolve(["state": state])
    }

    @objc func take(_ call: CAPPluginCall) {
        let fm = FileManager.default
        guard let dir = fm.containerURL(forSecurityApplicationGroupIdentifier: ShareInboxPlugin.group)?
            .appendingPathComponent("Partages", isDirectory: true) else { call.resolve(["files": []]); return }
        let items = (try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? []
        var files: [[String: Any]] = []
        for u in items.sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) {
            let raw = u.lastPathComponent
            let name = raw.components(separatedBy: "__").dropFirst().joined(separator: "__")
            if let d = try? Data(contentsOf: u) {
                let lower = name.lowercased()
                let type = lower.hasSuffix(".pdf") ? "application/pdf" : lower.hasSuffix(".png") ? "image/png"
                    : (lower.hasSuffix(".heic") || lower.hasSuffix(".heif")) ? "image/heic" : "image/jpeg"
                files.append(["name": name.isEmpty ? raw : name, "type": type, "data": d.base64EncodedString()])
            }
            try? fm.removeItem(at: u)
        }
        call.resolve(["files": files])
    }
}
