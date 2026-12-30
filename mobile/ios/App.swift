import UIKit
import UniformTypeIdentifiers
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication,
                     configurationForConnecting session: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Phone", sessionRole: session.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private let controller = Companion()
    private let shield = UIView()

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = controller
        self.window = window
        window.makeKeyAndVisible()
    }

    func sceneWillResignActive(_ scene: UIScene) {
        guard let window = window else { return }
        shield.frame = window.bounds
        shield.backgroundColor = .systemBackground
        window.addSubview(shield)
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        shield.removeFromSuperview()
        controller.resume()
    }
}

final class Companion: UIViewController, WKScriptMessageHandlerWithReply, WKNavigationDelegate, UIDocumentPickerDelegate {
    private var page: WKWebView!
    private var pickerReply: ((Any?, String?) -> Void)?
    private let worker = DispatchQueue(label: "jottermem.storage")
    private let entry = Bundle.main.url(forResource: "index", withExtension: "html")!

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "jotter")
        page = WKWebView(frame: .zero, configuration: config)
        page.navigationDelegate = self
        page.scrollView.contentInsetAdjustmentBehavior = .never
        view = page
        page.loadFileURL(entry, allowingReadAccessTo: entry)
    }

    func resume() { page?.evaluateJavaScript("window.resumeApp?.(); void 0") }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(navigationAction.request.url == entry ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.loadFileURL(entry, allowingReadAccessTo: entry)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.webView === page,
              let body = message.body as? [String: Any], let action = body["action"] as? String,
              let args = body["value"] as? [String: String] else {
            replyHandler(nil, "Invalid request.")
            return
        }
        switch action {
        case "pick":
            pickerReply = replyHandler
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
            picker.delegate = self
            present(picker, animated: true)
        case "copy":
            UIPasteboard.general.setItems([[UTType.utf8PlainText.identifier: args["text"] ?? ""]],
                options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(300)])
            replyHandler(NSNull(), nil)
        default:
            worker.async {
                do {
                    let value = try Storage.execute(action, args)
                    DispatchQueue.main.async { replyHandler(value ?? NSNull(), nil) }
                } catch {
                    DispatchQueue.main.async {
                        replyHandler(nil, "Cannot access storage. Unlock the phone or reconnect the folder.")
                    }
                }
            }
        }
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pickerReply?(NSNull(), nil)
        pickerReply = nil
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        defer { pickerReply = nil }
        guard let folder = urls.first, folder.startAccessingSecurityScopedResource() else {
            pickerReply?(nil, "Allow access to your sync folder.")
            return
        }
        defer { folder.stopAccessingSecurityScopedResource() }
        do {
            let data = try folder.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil)
            pickerReply?(data.base64EncodedString(), nil)
        } catch {
            pickerReply?(nil, "Choose a folder that supports persistent access.")
        }
    }
}
