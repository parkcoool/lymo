import Foundation

public enum LinkState: String, Codable, Sendable { case pending, sending, retry_wait, linked, action_required }
public struct ReceiptRecord: Codable, Sendable {
    public var receipt: LocalReceipt
    public var lastSharedAt: Date
    public var owner: String?
    public var importId: String?
}
public struct Submission: Codable, Identifiable, Sendable {
    public var id: UUID
    public var localReceiptId: UUID
    public var owner: String?
    public var state: LinkState = .pending
    public var retryCount = 0
    public var nextAttemptAt: Date?
    public var errorCode: String?
}
public struct LinkJournal: Codable, Sendable {
    public var version = 2
    public var migrated = true
    public var deletionPending = false
    public var deletedOwner: String?
    public var records: [ReceiptRecord] = []
    public var submissions: [Submission] = []
    public var requiresAuthenticationRecovery: Bool {
        submissions.contains { $0.state == .pending && $0.errorCode == "unauthenticated" }
    }
}
public struct ReceiptRequest: Encodable, Sendable {
    public let contractVersion = 2
    public let localReceiptId: UUID
    public let submissionId: UUID
    public let provider: String
    public let providerResourceId: String
}
public struct ReceiptResponse: Codable, Sendable {
    public let contractVersion: Int
    public let localReceiptId: UUID
    public let submissionId: UUID
    public let importId: String
    public init(contractVersion: Int, localReceiptId: UUID, submissionId: UUID, importId: String) {
        self.contractVersion = contractVersion; self.localReceiptId = localReceiptId
        self.submissionId = submissionId; self.importId = importId
    }
}
