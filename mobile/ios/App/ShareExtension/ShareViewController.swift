import UIKit
import UniformTypeIdentifiers

// « Partager » → MemoDoc : on dépose les PDF et photos dans le dossier partagé avec l'appli,
// puis on ouvre MemoDoc, qui les envoie et propose de les ranger.
class ShareViewController: UIViewController {
    private let group = "group.fr.memodoc.famille"
    private let label = UILabel()
    private let spinner = UIActivityIndicatorView(style: .large)
    private var started = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        let title = UILabel()
        title.text = "MemoDoc"
        title.font = .boldSystemFont(ofSize: 22)
        title.textColor = UIColor(red: 0.12, green: 0.40, blue: 0.28, alpha: 1)
        label.text = "Préparation du document…"
        label.numberOfLines = 0
        label.textAlignment = .center
        label.font = .systemFont(ofSize: 17)
        spinner.startAnimating()
        let stack = UIStackView(arrangedSubviews: [title, spinner, label])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 18
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 28),
            stack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -28),
        ])
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if started { return }
        started = true
        let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        guard let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?
            .appendingPathComponent("Partages", isDirectory: true) else { return finish(0) }
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let stamp = String(Int(Date().timeIntervalSince1970 * 1000))
        let wait = DispatchGroup()
        var saved = 0
        let lock = NSLock()
        for (i, p) in providers.enumerated() {
            let type: UTType
            if p.hasItemConformingToTypeIdentifier(UTType.pdf.identifier) { type = .pdf }
            else if p.hasItemConformingToTypeIdentifier(UTType.image.identifier) { type = .image }
            else { continue }
            wait.enter()
            p.loadFileRepresentation(forTypeIdentifier: type.identifier) { url, _ in
                defer { wait.leave() }
                guard let url = url else { return }
                var name = p.suggestedName ?? url.deletingPathExtension().lastPathComponent
                let ext = url.pathExtension.isEmpty ? (type == .pdf ? "pdf" : "jpg") : url.pathExtension
                if !name.lowercased().hasSuffix("." + ext.lowercased()) { name += "." + ext }
                name = name.replacingOccurrences(of: "/", with: "-")
                let dest = dir.appendingPathComponent(String(format: "%@-%03d__%@", stamp, i, name))
                if (try? FileManager.default.copyItem(at: url, to: dest)) != nil {
                    lock.lock(); saved += 1; lock.unlock()
                }
            }
        }
        wait.notify(queue: .main) { self.finish(saved) }
    }

    private func finish(_ saved: Int) {
        spinner.stopAnimating()
        if saved == 0 {
            label.text = "MemoDoc accepte les PDF et les photos. Ce fichier n'a pas pu être ajouté."
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { self.extensionContext?.completeRequest(returningItems: nil) }
            return
        }
        label.text = saved > 1 ? "\(saved) fichiers ajoutés. Ouverture de MemoDoc…" : "Document ajouté. Ouverture de MemoDoc…"
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
            let opened = self.openApp()
            if !opened { self.label.text = "Document ajouté. Ouvrez MemoDoc pour le ranger." }
            DispatchQueue.main.asyncAfter(deadline: .now() + (opened ? 0.3 : 2.5)) {
                self.extensionContext?.completeRequest(returningItems: nil)
            }
        }
    }

    // Ouvre l'appli MemoDoc (memodoc://partage). Une extension ne peut pas appeler UIApplication.open
    // directement : on passe par la même méthode, retrouvée sur l'objet application.
    private func openApp() -> Bool {
        guard let url = URL(string: "memodoc://partage") else { return false }
        let sel = NSSelectorFromString("openURL:options:completionHandler:")
        var r: UIResponder? = self
        while let cur = r {
            if cur.isKind(of: NSClassFromString("UIApplication") ?? UIResponder.self) && cur.responds(to: sel),
               let imp = cur.method(for: sel) {
                typealias OpenFn = @convention(c) (AnyObject, Selector, URL, NSDictionary, AnyObject?) -> Void
                let fn = unsafeBitCast(imp, to: OpenFn.self)
                fn(cur, sel, url, NSDictionary(), nil)
                return true
            }
            r = cur.next
        }
        return false
    }
}
