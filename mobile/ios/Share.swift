import UIKit
import Social
import UniformTypeIdentifiers

final class ShareController: SLComposeServiceViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Review in Jottermem"
        placeholder = "Share text for review in the app"
        navigationItem.rightBarButtonItem?.title = "Keep"
        guard (contentText ?? "").isEmpty,
              let item = extensionContext?.inputItems.first as? NSExtensionItem,
              let provider = item.attachments?.first(where: { $0.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) })
        else { return }
        provider.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { [weak self] value, _ in
            guard let text = value as? String else { return }
            DispatchQueue.main.async {
                guard let self = self, (self.contentText ?? "").isEmpty else { return }
                self.textView.text = text
                self.validateContent()
            }
        }
    }

    override func isContentValid() -> Bool {
        let text = contentText ?? ""
        return !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && text.utf16.count <= 10000
    }

    override func didSelectPost() {
        guard isContentValid() else { return }
        do {
            let item = try Storage.inbox().appendingPathComponent(UUID().uuidString)
            try Storage.store(contentText, in: item)
            extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
        } catch {
            extensionContext?.cancelRequest(withError: error)
        }
    }
}
