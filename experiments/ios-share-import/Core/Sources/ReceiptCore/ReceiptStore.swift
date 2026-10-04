import Foundation
import Darwin

/// 서버 importId와 구분하는 기기 내부 접수 기록.
public struct LocalReceipt: Codable, Equatable, Identifiable, Sendable {
    public let id: UUID
    public let resource: SharedResource
    public let receivedAt: Date
}

public struct SaveResult: Sendable {
    public let receipt: LocalReceipt
    public let isDuplicate: Bool
}

/// 앱과 확장의 중복 판정 및 쓰기를 파일 잠금으로 보호한다.
public final class ReceiptStore {
    private let directory: URL

    public init(directory: URL) { self.directory = directory }

    public func all() throws -> [LocalReceipt] {
        try withLock { try read().sorted { $0.receivedAt > $1.receivedAt } }
    }

    public func save(_ resource: SharedResource) throws -> SaveResult {
        guard resource.isValidExperimentResource else { throw ReceiptFailure.unsupportedInput }
        return try withLock {
            var receipts = try read()
            if let existing = receipts.first(where: { $0.resource == resource }) {
                return SaveResult(receipt: existing, isDuplicate: true)
            }
            let receipt = LocalReceipt(id: UUID(), resource: resource, receivedAt: Date(timeIntervalSince1970: Date().timeIntervalSince1970.rounded(.down)))
            receipts.append(receipt)
            let encoder = JSONEncoder()
            encoder.dateEncodingStrategy = .iso8601
            do {
                try encoder.encode(receipts).write(to: dataURL, options: [.atomic, .completeFileProtectionUnlessOpen])
            } catch { throw ReceiptFailure.storageFailed }
            return SaveResult(receipt: receipt, isDuplicate: false)
        }
    }

    private var dataURL: URL { directory.appendingPathComponent("receipts-v1.json") }

    private func read() throws -> [LocalReceipt] {
        guard FileManager.default.fileExists(atPath: dataURL.path) else { return [] }
        do {
            let decoder = JSONDecoder()
            decoder.dateDecodingStrategy = .iso8601
            let receipts = try decoder.decode([LocalReceipt].self, from: Data(contentsOf: dataURL))
            guard Set(receipts.map(\.id)).count == receipts.count,
                  Set(receipts.map { "\($0.resource.provider):\($0.resource.resourceID)" }).count == receipts.count,
                  receipts.allSatisfy({ receipt in
                      receipt.resource.isValidExperimentResource
                  }) else { throw ReceiptFailure.unreadableStore }
            return receipts
        } catch { throw ReceiptFailure.unreadableStore }
    }

    private func withLock<T>(_ operation: () throws -> T) throws -> T {
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        } catch { throw ReceiptFailure.storageFailed }
        let descriptor = open(directory.appendingPathComponent("receipts.lock").path, O_CREAT | O_RDWR, S_IRUSR | S_IWUSR)
        guard descriptor >= 0 else { throw ReceiptFailure.storageFailed }
        defer { close(descriptor) }
        guard flock(descriptor, LOCK_EX) == 0 else { throw ReceiptFailure.storageFailed }
        defer { flock(descriptor, LOCK_UN) }
        return try operation()
    }
}
