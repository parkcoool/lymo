import Foundation
import CryptoKit

/// 앱과 확장이 동일한 설정으로 같은 App Group에 접근한다.
enum SharedContainer {
    static func store() throws -> ReceiptStore {
        guard let identifier = Bundle.main.object(forInfoDictionaryKey: "LymoAppGroup") as? String,
              let directory = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: identifier) else {
            throw ReceiptFailure.sharedContainerUnavailable
        }
        return ReceiptStore(directory: directory.appendingPathComponent("LymoReceipts", isDirectory: true))
    }

    /// 실제 기기 검증용 요약만 지원되는 Library 경로에 저장한다. 원본 입력과 계정은 넣지 않는다.
    static func writeVerification(_ journal: LinkJournal) throws {
        guard let identifier = Bundle.main.object(forInfoDictionaryKey: "LymoAppGroup") as? String,
              let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: identifier) else {
            throw ReceiptFailure.sharedContainerUnavailable
        }
        func digest(_ value: String) -> String {
            SHA256.hash(data: Data(value.lowercased().utf8)).map { String(format: "%02x", $0) }.joined()
        }
        let receipts: [[String: Any]] = journal.records.map { record in
            var value: [String: Any] = ["receiptDigest": digest(record.receipt.id.uuidString)]
            if let importId = record.importId { value["importDigest"] = digest(importId) }
            return value
        }
        let submissions: [[String: Any]] = journal.submissions.map { request in
            var value: [String: Any] = ["requestDigest": digest(request.id.uuidString),
                "receiptDigest": digest(request.localReceiptId.uuidString), "state": request.state.rawValue,
                "retryCount": request.retryCount]
            if let error = request.errorCode { value["error"] = error }
            return value
        }
        let value: [String: Any] = ["version": 1, "generatedAt": Date().ISO8601Format(),
            "receipts": receipts, "submissions": submissions]
        let directory = container.appendingPathComponent("Library/Verification", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try JSONSerialization.data(withJSONObject: value).write(to: directory.appendingPathComponent("receipt-summary.json"),
            options: [.atomic, .completeFileProtectionUnlessOpen])
    }

}
