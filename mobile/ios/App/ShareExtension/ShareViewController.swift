import UIKit
import UniformTypeIdentifiers

// « Partager » → MemoDoc : l'extension envoie elle-même les PDF et photos au serveur de la famille.
// Le serveur lit le document et le range tout seul ; une notification prévient quand c'est fait.
class ShareViewController: UIViewController {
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
        guard let auth = SharedAuth.load() else {
            return finish("Ouvrez d'abord MemoDoc (connecté), puis revenez ici. Ensuite, « Partager » enverra vos documents directement.\n\n(\(SharedAuth.why()))", ok: false)
        }
        let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        let tmp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try? FileManager.default.createDirectory(at: tmp, withIntermediateDirectories: true)
        let wait = DispatchGroup()
        let lock = NSLock()
        var files: [(Int, URL, String, String)] = []   // ordre, fichier, nom, type
        for (i, p) in providers.enumerated() {
            let isPdf = p.hasItemConformingToTypeIdentifier(UTType.pdf.identifier)
            guard isPdf || p.hasItemConformingToTypeIdentifier(UTType.image.identifier) else { continue }
            wait.enter()
            p.loadFileRepresentation(forTypeIdentifier: isPdf ? UTType.pdf.identifier : UTType.image.identifier) { url, _ in
                defer { wait.leave() }
                guard let url = url else { return }
                var name = (p.suggestedName ?? url.deletingPathExtension().lastPathComponent).replacingOccurrences(of: "/", with: "-")
                if isPdf {
                    if !name.lowercased().hasSuffix(".pdf") { name += ".pdf" }
                    let dest = tmp.appendingPathComponent("\(i).pdf")
                    if (try? FileManager.default.copyItem(at: url, to: dest)) != nil {
                        lock.lock(); files.append((i, dest, name, "application/pdf")); lock.unlock()
                    }
                } else if let jpg = Self.jpeg(at: url) {
                    // Photos (même HEIC) : en JPEG, réduites, pour un envoi rapide.
                    name = (name as NSString).deletingPathExtension + ".jpg"
                    let dest = tmp.appendingPathComponent("\(i).jpg")
                    if (try? jpg.write(to: dest)) != nil {
                        lock.lock(); files.append((i, dest, name, "image/jpeg")); lock.unlock()
                    }
                }
            }
        }
        wait.notify(queue: .main) {
            let sorted = files.sorted { $0.0 < $1.0 }
            if sorted.isEmpty { return self.finish("MemoDoc accepte les PDF et les photos. Ce fichier n'a pas pu être ajouté.", ok: false) }
            self.label.text = sorted.count > 1 ? "Envoi de \(sorted.count) fichiers…" : "Envoi du document…"
            self.upload(sorted.map { ($0.1, $0.2, $0.3) }, auth: auth, tmp: tmp)
        }
    }

    private static func jpeg(at url: URL) -> Data? {
        guard let img = UIImage(contentsOfFile: url.path) else { return nil }
        let maxSide: CGFloat = 2400
        let k = min(1, maxSide / max(img.size.width, img.size.height))
        let size = CGSize(width: (img.size.width * k).rounded(), height: (img.size.height * k).rounded())
        let fmt = UIGraphicsImageRendererFormat()
        fmt.scale = 1
        let out = UIGraphicsImageRenderer(size: size, format: fmt).image { _ in img.draw(in: CGRect(origin: .zero, size: size)) }
        return out.jpegData(compressionQuality: 0.9)
    }

    private func upload(_ files: [(URL, String, String)], auth: (url: String, token: String), tmp: URL) {
        guard let endpoint = URL(string: auth.url + "/api/uploads/background") else {
            return finish("L'adresse du serveur MemoDoc est invalide. Ouvrez MemoDoc pour vérifier.", ok: false)
        }
        let boundary = "memodoc-" + UUID().uuidString
        let bodyURL = tmp.appendingPathComponent("body")
        FileManager.default.createFile(atPath: bodyURL.path, contents: nil)
        guard let out = try? FileHandle(forWritingTo: bodyURL) else { return finish("Envoi impossible.", ok: false) }
        for (file, name, type) in files {
            let safe = name.replacingOccurrences(of: "\"", with: "'")
            out.write("--\(boundary)\r\nContent-Disposition: form-data; name=\"files\"; filename=\"\(safe)\"\r\nContent-Type: \(type)\r\n\r\n".data(using: .utf8)!)
            if let d = try? Data(contentsOf: file) { out.write(d) }
            out.write("\r\n".data(using: .utf8)!)
        }
        out.write("--\(boundary)--\r\n".data(using: .utf8)!)
        try? out.close()

        var req = URLRequest(url: endpoint, timeoutInterval: 600)
        req.httpMethod = "POST"
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        req.setValue("Bearer \(auth.token)", forHTTPHeaderField: "Authorization")
        req.setValue("1", forHTTPHeaderField: "X-Miff")
        req.setValue("1", forHTTPHeaderField: "X-Miff-App")
        URLSession.shared.uploadTask(with: req, fromFile: bodyURL) { _, resp, err in
            try? FileManager.default.removeItem(at: tmp)
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            DispatchQueue.main.async {
                if err != nil || code == 0 {
                    self.finish("Impossible de joindre le serveur MemoDoc. Vérifiez la connexion et réessayez.", ok: false)
                } else if code == 401 {
                    self.finish("Votre session MemoDoc est terminée. Ouvrez MemoDoc pour vous reconnecter, puis réessayez.", ok: false)
                } else if code >= 400 {
                    self.finish("Le serveur MemoDoc n'a pas accepté ce fichier (erreur \(code)).", ok: false)
                } else {
                    self.finish("Envoyé ! MemoDoc lit le document et le range tout seul. Une notification vous préviendra.", ok: true)
                }
            }
        }.resume()
    }

    private func finish(_ text: String, ok: Bool) {
        spinner.stopAnimating()
        label.text = (ok ? "✅ " : "⚠️ ") + text
        DispatchQueue.main.asyncAfter(deadline: .now() + (ok ? 1.8 : 3.5)) {
            self.extensionContext?.completeRequest(returningItems: nil)
        }
    }
}
