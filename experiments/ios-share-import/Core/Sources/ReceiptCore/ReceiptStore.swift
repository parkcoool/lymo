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
        try snapshot().records.sorted { $0.lastSharedAt > $1.lastSharedAt }.map(\.receipt)
    }

    public func snapshot() throws -> LinkJournal { try withLock { try readJournal() } }

    public func save(_ resource: SharedResource) throws -> SaveResult {
        guard resource.isValidExperimentResource else { throw ReceiptFailure.unsupportedInput }
        return try withLock {
            var journal = try readJournal()
            guard !journal.deletionPending else { throw ReceiptFailure.storageFailed }
            let now = Date(timeIntervalSince1970: Date().timeIntervalSince1970.rounded(.down))
            let existing = journal.records.firstIndex { $0.receipt.resource == resource }
            let receipt: LocalReceipt
            if let index = existing {
                receipt = journal.records[index].receipt
                journal.records[index].lastSharedAt = now
            } else {
                receipt = LocalReceipt(id: UUID(), resource: resource, receivedAt: now)
                journal.records.append(ReceiptRecord(receipt: receipt, lastSharedAt: now))
            }
            let owner = journal.records.first { $0.receipt.id == receipt.id }?.owner
            journal.submissions.append(Submission(id: UUID(), localReceiptId: receipt.id, owner: owner))
            try write(journal)
            return SaveResult(receipt: receipt, isDuplicate: existing != nil)
        }
    }

    /// 보내기 전에 소유자와 시도 횟수를 저장한다. 앱 종료로 상한을 초기화하지 않는다.
    public func begin(_ id: UUID, owner: String, now: Date) throws -> ReceiptRequest? {
        try withLock {
            var journal = try readJournal()
            guard !journal.deletionPending, journal.deletedOwner != owner,
                  let index = journal.submissions.firstIndex(where: { $0.id == id }),
                  let recordIndex = journal.records.firstIndex(where: { $0.receipt.id == journal.submissions[index].localReceiptId }) else { return nil }
            var submission = journal.submissions[index]
            guard submission.state != .linked && submission.state != .action_required else { return nil }
            if (submission.owner != nil && submission.owner != owner) ||
                (journal.records[recordIndex].owner != nil && journal.records[recordIndex].owner != owner) {
                submission.state = .action_required; submission.errorCode = "owner_changed"
                journal.submissions[index] = submission; try write(journal); return nil
            }
            if submission.state == .retry_wait, let next = submission.nextAttemptAt, next > now { return nil }
            if submission.state == .sending || submission.state == .retry_wait {
                guard submission.retryCount < 3 else {
                    submission.state = .action_required; submission.errorCode = "retry_exhausted"
                    journal.submissions[index] = submission; try write(journal); return nil
                }
                submission.retryCount += 1
            }
            submission.owner = owner; submission.state = .sending; submission.nextAttemptAt = nil
            journal.records[recordIndex].owner = owner; journal.submissions[index] = submission
            try write(journal)
            let record = journal.records[recordIndex].receipt
            return ReceiptRequest(localReceiptId: record.id, submissionId: id, provider: record.resource.provider, providerResourceId: record.resource.resourceID)
        }
    }

    public func complete(_ response: ReceiptResponse, owner: String) throws {
        try withLock {
            var journal = try readJournal()
            guard !journal.deletionPending, journal.deletedOwner != owner,
                  let index = journal.submissions.firstIndex(where: { $0.id == response.submissionId }),
                  let recordIndex = journal.records.firstIndex(where: { $0.receipt.id == response.localReceiptId }),
                  journal.submissions[index].state == .sending,
                  journal.submissions[index].localReceiptId == response.localReceiptId,
                  journal.submissions[index].owner == owner,
                  journal.records[recordIndex].owner == owner else { throw ReceiptFailure.invalidResponse }
            guard response.contractVersion == 2,
                  response.importId.range(of: "^[0-9A-HJKMNP-TV-Z]{26}$", options: .regularExpression) != nil,
                  journal.records[recordIndex].importId == nil || journal.records[recordIndex].importId == response.importId else {
                throw ReceiptFailure.invalidResponse
            }
            journal.records[recordIndex].importId = response.importId
            journal.submissions[index].state = .linked; journal.submissions[index].errorCode = nil
            try write(journal)
        }
    }

    public func fail(_ id: UUID, owner: String, code: String, retryAfterSeconds: Int? = nil, now: Date) throws {
        try withLock {
            var journal = try readJournal()
            guard !journal.deletionPending, let index = journal.submissions.firstIndex(where: { $0.id == id }),
                  journal.submissions[index].owner == owner, journal.submissions[index].state == .sending else { return }
            var submission = journal.submissions[index]
            submission.errorCode = code
            if code == "offline" { submission.state = .pending; submission.retryCount = max(0, submission.retryCount - 1) }
            else if code == "unauthenticated" { submission.state = .pending }
            else if ["network_timeout", "service_unavailable", "rate_limited"].contains(code), submission.retryCount < 3 {
                submission.state = .retry_wait
                let delay = max([2,4,8][submission.retryCount], max(0, retryAfterSeconds ?? 0))
                submission.nextAttemptAt = now.addingTimeInterval(TimeInterval(delay))
            } else { submission.state = .action_required }
            journal.submissions[index] = submission; try write(journal)
        }
    }

    public func retry(_ id: UUID, owner: String) throws {
        try withLock {
            var journal = try readJournal()
            guard !journal.deletionPending, let index = journal.submissions.firstIndex(where: { $0.id == id }),
                  journal.submissions[index].owner == owner,
                  journal.submissions[index].state == .action_required,
                  ["network_timeout", "service_unavailable", "rate_limited", "retry_exhausted"].contains(journal.submissions[index].errorCode ?? "") else { return }
            journal.submissions[index].state = .pending; journal.submissions[index].retryCount = 0
            journal.submissions[index].nextAttemptAt = nil; try write(journal)
        }
    }

    /// 삭제 표식을 공유 확장과 함께 잠금 안에서 저장한다. 늦은 응답은 적용하지 않는다.
    public func beginDeletion(owner: String) throws {
        try withLock {
            var journal = try readJournal()
            guard journal.records.allSatisfy({ $0.owner == nil || $0.owner == owner }) else { throw ReceiptFailure.invalidResponse }
            journal.deletionPending = true; journal.deletedOwner = owner
            try write(journal)
        }
    }

    public func finishDeletion(owner: String) throws {
        try withLock {
            let journal = try readJournal()
            guard journal.deletionPending, journal.deletedOwner == owner else { throw ReceiptFailure.invalidResponse }
            // 기존 백업도 삭제한다. 삭제 실패는 완료로 표시하지 않는다.
            if FileManager.default.fileExists(atPath: legacyURL.path) { try FileManager.default.removeItem(at: legacyURL) }
            var cleared = LinkJournal(); cleared.deletedOwner = owner
            try write(cleared)
        }
    }

    private var dataURL: URL { directory.appendingPathComponent("receipts-v2.json") }
    private var legacyURL: URL { directory.appendingPathComponent("receipts-v1.json") }

    private func readJournal() throws -> LinkJournal {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let value = try decoder.singleValueContainer().decode(String.self)
            let formatter = ISO8601DateFormatter()
            formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            if let date = formatter.date(from: value) { return date }
            formatter.formatOptions = [.withInternetDateTime]
            guard let date = formatter.date(from: value) else { throw ReceiptFailure.unreadableStore }
            return date
        }
        if FileManager.default.fileExists(atPath: dataURL.path) {
            do {
                let journal = try decoder.decode(LinkJournal.self, from: Data(contentsOf: dataURL))
                guard journal.version == 2, journal.migrated,
                      Set(journal.records.map { $0.receipt.id }).count == journal.records.count,
                      Set(journal.records.map { $0.receipt.resource.resourceID }).count == journal.records.count,
                      Set(journal.submissions.map(\.id)).count == journal.submissions.count,
                      journal.records.allSatisfy({ record in
                          record.receipt.resource.isValidExperimentResource && (record.importId == nil ||
                              (record.owner != nil && record.importId?.range(of: "^[0-9A-HJKMNP-TV-Z]{26}$", options: .regularExpression) != nil))
                      }),
                      journal.submissions.allSatisfy({ submission in
                          (0...3).contains(submission.retryCount) && journal.records.contains { $0.receipt.id == submission.localReceiptId }
                      }) else { throw ReceiptFailure.unreadableStore }
                return journal
            } catch { throw ReceiptFailure.unreadableStore }
        }
        var journal = LinkJournal()
        if FileManager.default.fileExists(atPath: legacyURL.path) {
            do {
                let receipts = try decoder.decode([LocalReceipt].self, from: Data(contentsOf: legacyURL))
                guard Set(receipts.map(\.id)).count == receipts.count,
                      Set(receipts.map { $0.resource.resourceID }).count == receipts.count,
                      receipts.allSatisfy({ $0.resource.provider == "youtubeMusicExperiment" &&
                          $0.resource.resourceID.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil }) else { throw ReceiptFailure.unreadableStore }
                for receipt in receipts {
                    let converted = LocalReceipt(id: receipt.id, resource: SharedResource(provider: "youtube_music", resourceID: receipt.resource.resourceID), receivedAt: receipt.receivedAt)
                    journal.records.append(ReceiptRecord(receipt: converted, lastSharedAt: receipt.receivedAt))
                    journal.submissions.append(Submission(id: UUID(), localReceiptId: receipt.id))
                }
            } catch { throw ReceiptFailure.unreadableStore }
        }
        try write(journal)
        return journal
    }

    private func write(_ journal: LinkJournal) throws {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .custom { date, encoder in
            let formatter = ISO8601DateFormatter()
            formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            var container = encoder.singleValueContainer()
            try container.encode(formatter.string(from: date))
        }
        do { try encoder.encode(journal).write(to: dataURL, options: [.atomic, .completeFileProtectionUnlessOpen]) }
        catch { throw ReceiptFailure.storageFailed }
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
