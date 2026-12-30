import Foundation

enum StorageError: Error { case unavailable }

enum Storage {
    static let files = FileManager.default

    // Only pending shares go in the App Group. The library and folder bookmark
    // remain inaccessible to the share extension.
    static func inbox() throws -> URL {
        guard let group = Bundle.main.object(forInfoDictionaryKey: "JotterGroup") as? String,
              let container = files.containerURL(forSecurityApplicationGroupIdentifier: group)
        else { throw StorageError.unavailable }
        return try directory(container.appendingPathComponent("Inbox"))
    }

    static func directory(_ url: URL) throws -> URL {
        var folder = url
        try files.createDirectory(at: folder, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try folder.setResourceValues(values)
        return folder
    }

    static func store(_ text: String, in url: URL) throws {
        try Data(text.utf8).write(to: url, options: [.atomic, .completeFileProtection])
    }

    static func execute(_ action: String, _ args: [String: String]) throws -> Any? {
        switch action {
        case "save", "load":
            let base = try files.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                     appropriateFor: nil, create: true)
            let library = try directory(base.appendingPathComponent("Vault")).appendingPathComponent("library")
            if action == "load" {
                guard files.fileExists(atPath: library.path) else { return nil }
                return try String(contentsOf: library, encoding: .utf8)
            }
            guard let json = args["json"] else { throw StorageError.unavailable }
            try store(json, in: library)
        case "inbox":
            let items = try files.contentsOfDirectory(at: inbox(), includingPropertiesForKeys: nil)
            if let item = items.first(where: { UUID(uuidString: $0.lastPathComponent) != nil }) {
                return ["id": item.lastPathComponent, "text": try String(contentsOf: item, encoding: .utf8)]
            }
        case "dismiss":
            guard let name = args["id"], UUID(uuidString: name) != nil else { throw StorageError.unavailable }
            try files.removeItem(at: inbox().appendingPathComponent(name))
        case "release": break // Bookmark is removed from the vault by the app.
        default: return try sync(action, args)
        }
        return nil
    }

    private static func sync(_ action: String, _ args: [String: String]) throws -> Any? {
        var stale = false
        guard let bookmark = Data(base64Encoded: args["folder"] ?? "") else { throw StorageError.unavailable }
        let root = try URL(resolvingBookmarkData: bookmark, options: [],
                           relativeTo: nil, bookmarkDataIsStale: &stale)
        guard !stale, root.startAccessingSecurityScopedResource() else { throw StorageError.unavailable }
        defer { root.stopAccessingSecurityScopedResource() }
        let coordinator = NSFileCoordinator()
        var error: NSError?
        var result: Result<Any?, Error> = .failure(StorageError.unavailable)
        let limit = 8 * 1024 * 1024
        if action == "list" {
            coordinator.coordinate(readingItemAt: root, options: [], error: &error) { url in
                result = Result { try files.contentsOfDirectory(atPath: url.path) }
            }
        } else {
            guard let name = args["name"],
                  name.range(of: #"^jottermem-[a-f0-9-]{36}\.jms$"#, options: .regularExpression) != nil
            else { throw StorageError.unavailable }
            let file = root.appendingPathComponent(name)
            if action == "read" {
                coordinator.coordinate(readingItemAt: file, options: [], error: &error) { url in
                    result = Result {
                        let meta = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
                        guard meta.isRegularFile == true, meta.isSymbolicLink != true,
                              let size = meta.fileSize, size <= limit else { throw StorageError.unavailable }
                        return try Data(contentsOf: url).base64EncodedString()
                    }
                }
            } else if action == "write", let bytes = Data(base64Encoded: args["data"] ?? ""), bytes.count <= limit {
                coordinator.coordinate(writingItemAt: file, options: .forReplacing, error: &error) { url in
                    result = Result {
                        try bytes.write(to: url, options: .atomic)
                        return nil
                    }
                }
            }
        }
        if let error = error { throw error }
        return try result.get()
    }
}
