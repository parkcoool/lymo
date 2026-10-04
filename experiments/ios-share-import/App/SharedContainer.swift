import Foundation

/// 앱과 확장이 동일한 설정으로 같은 App Group에 접근한다.
enum SharedContainer {
    static func store() throws -> ReceiptStore {
        guard let identifier = Bundle.main.object(forInfoDictionaryKey: "LymoAppGroup") as? String,
              let directory = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: identifier) else {
            throw ReceiptFailure.sharedContainerUnavailable
        }
        return ReceiptStore(directory: directory.appendingPathComponent("LymoReceipts", isDirectory: true))
    }
}
