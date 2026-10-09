import XCTest
@testable import ReceiptCore

final class ReceiptLinkTests: XCTestCase {
    private let resource = SharedResource(provider: "youtube_music", resourceID: "Fixture0001")
    private let now = Date(timeIntervalSince1970: 1_800_000_000)
    private func directory() -> URL { FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString) }

    func testMigrationKeepsOriginalAndRequestAcrossRestart() throws {
        let folder = directory(); defer { try? FileManager.default.removeItem(at: folder) }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let old = LocalReceipt(id: UUID(), resource: SharedResource(provider: "youtubeMusicExperiment", resourceID: "Fixture0001"), receivedAt: now)
        let encoder = JSONEncoder(); encoder.dateEncodingStrategy = .iso8601
        let original = try encoder.encode([old]); let file = folder.appendingPathComponent("receipts-v1.json")
        try original.write(to: file)
        let first = try ReceiptStore(directory: folder).snapshot()
        let restored = try ReceiptStore(directory: folder).snapshot()
        XCTAssertEqual(restored.records[0].receipt.id, old.id)
        XCTAssertEqual(restored.records[0].receipt.resource.provider, "youtube_music")
        XCTAssertEqual(restored.submissions[0].id, first.submissions[0].id)
        XCTAssertEqual(try Data(contentsOf: file), original)
    }

    func testInterruptedSendingKeepsIdAndStopsAfterThreeRetries() throws {
        let folder = directory(); defer { try? FileManager.default.removeItem(at: folder) }
        let store = ReceiptStore(directory: folder); _ = try store.save(resource)
        let id = try XCTUnwrap(store.snapshot().submissions.first?.id)
        XCTAssertEqual(try store.begin(id, owner: "fixture-owner", now: now)?.submissionId, id)
        for expected in 1...3 {
            let restarted = ReceiptStore(directory: folder)
            XCTAssertEqual(try restarted.begin(id, owner: "fixture-owner", now: now)?.submissionId, id)
            XCTAssertEqual(try restarted.snapshot().submissions[0].retryCount, expected)
        }
        XCTAssertNil(try store.begin(id, owner: "fixture-owner", now: now))
        XCTAssertEqual(try store.snapshot().submissions[0].state, .action_required)
        try store.retry(id, owner: "fixture-owner")
        XCTAssertEqual(try store.begin(id, owner: "fixture-owner", now: now)?.submissionId, id)
    }

    func testBackoffAndPermanentErrorPreserveRecord() throws {
        let folder = directory(); defer { try? FileManager.default.removeItem(at: folder) }
        let store = ReceiptStore(directory: folder); _ = try store.save(resource)
        let id = try XCTUnwrap(store.snapshot().submissions.first?.id)
        _ = try store.begin(id, owner: "fixture-owner", now: now)
        try store.fail(id, owner: "fixture-owner", code: "rate_limited", retryAfterSeconds: 20, now: now)
        XCTAssertNil(try store.begin(id, owner: "fixture-owner", now: now.addingTimeInterval(19)))
        XCTAssertNotNil(try store.begin(id, owner: "fixture-owner", now: now.addingTimeInterval(20)))
        try store.fail(id, owner: "fixture-owner", code: "invalid_resource", now: now)
        try store.retry(id, owner: "fixture-owner")
        XCTAssertNil(try store.begin(id, owner: "fixture-owner", now: now))
        XCTAssertEqual(try store.all().count, 1)
    }

    func testNewSharePreservesExistingLinkAndOwnerBoundary() throws {
        let folder = directory(); defer { try? FileManager.default.removeItem(at: folder) }
        let store = ReceiptStore(directory: folder); let saved = try store.save(resource)
        let id = try XCTUnwrap(store.snapshot().submissions.first?.id)
        _ = try store.begin(id, owner: "fixture-owner", now: now)
        let response = ReceiptResponse(contractVersion: 2, localReceiptId: saved.receipt.id, submissionId: id, importId: "01ARZ3NDEKTSV4RRFFQ69G5FAV")
        try store.complete(response, owner: "fixture-owner")
        _ = try store.save(resource)
        let next = try XCTUnwrap(store.snapshot().submissions.last?.id)
        XCTAssertNotEqual(next, id)
        XCTAssertNil(try store.begin(next, owner: "another-owner", now: now))
        XCTAssertEqual(try store.snapshot().records[0].importId, response.importId)
        XCTAssertEqual(try store.snapshot().submissions.last?.state, .action_required)
    }

    func testDeletionRejectsLateResponseAndRemovesLegacyBackup() throws {
        let folder = directory(); defer { try? FileManager.default.removeItem(at: folder) }
        let store = ReceiptStore(directory: folder); let saved = try store.save(resource)
        let id = try XCTUnwrap(store.snapshot().submissions.first?.id)
        _ = try store.begin(id, owner: "fixture-owner", now: now)
        try store.beginDeletion(owner: "fixture-owner")
        XCTAssertThrowsError(try store.save(resource))
        XCTAssertThrowsError(try store.complete(ReceiptResponse(contractVersion: 2, localReceiptId: saved.receipt.id, submissionId: id, importId: "01ARZ3NDEKTSV4RRFFQ69G5FAV"), owner: "fixture-owner"))
        try store.finishDeletion(owner: "fixture-owner")
        XCTAssertTrue(try store.all().isEmpty)
        XCTAssertThrowsError(try store.complete(ReceiptResponse(contractVersion: 2, localReceiptId: saved.receipt.id, submissionId: id, importId: "01ARZ3NDEKTSV4RRFFQ69G5FAV"), owner: "fixture-owner"))
    }

    func testOfflineWaitDoesNotConsumeRetryAndKeepsFractionalDelay() throws {
        let folder = directory(); defer { try? FileManager.default.removeItem(at: folder) }
        let store = ReceiptStore(directory: folder); _ = try store.save(resource)
        let id = try XCTUnwrap(store.snapshot().submissions.first?.id)
        let time = now.addingTimeInterval(0.75)
        _ = try store.begin(id, owner: "fixture-owner", now: time)
        try store.fail(id, owner: "fixture-owner", code: "network_timeout", now: time)
        XCTAssertNil(try store.begin(id, owner: "fixture-owner", now: time.addingTimeInterval(1.99)))
        XCTAssertNotNil(try store.begin(id, owner: "fixture-owner", now: time.addingTimeInterval(2)))
        try store.fail(id, owner: "fixture-owner", code: "offline", now: time)
        XCTAssertEqual(try store.snapshot().submissions[0].retryCount, 0)
        XCTAssertEqual(try store.snapshot().submissions[0].state, .pending)
    }

    func testCorruptMigratedJournalDoesNotFallBackOrOverwrite() throws {
        let folder = directory(); defer { try? FileManager.default.removeItem(at: folder) }
        let store = ReceiptStore(directory: folder); _ = try store.save(resource)
        let file = folder.appendingPathComponent("receipts-v2.json")
        let corrupt = Data("broken journal".utf8); try corrupt.write(to: file)
        XCTAssertThrowsError(try store.snapshot())
        XCTAssertThrowsError(try store.save(resource))
        XCTAssertEqual(try Data(contentsOf: file), corrupt)
    }

    func testAuthenticationFailureWaitsAcrossRestartWithoutChangingRequest() throws {
        let folder = directory(); defer { try? FileManager.default.removeItem(at: folder) }
        let store = ReceiptStore(directory: folder); let receipt = try store.save(resource).receipt
        let id = try XCTUnwrap(store.snapshot().submissions.first?.id)
        _ = try store.begin(id, owner: "fixture-owner", now: now)
        try store.fail(id, owner: "fixture-owner", code: "unauthenticated", now: now)
        let restarted = ReceiptStore(directory: folder)
        XCTAssertTrue(try restarted.snapshot().requiresAuthenticationRecovery)
        XCTAssertEqual(try restarted.snapshot().submissions[0].state, .pending)
        XCTAssertEqual(try restarted.snapshot().submissions[0].retryCount, 0)
        XCTAssertEqual(try restarted.snapshot().submissions[0].id, id)
        _ = try restarted.begin(id, owner: "fixture-owner", now: now)
        try restarted.complete(ReceiptResponse(contractVersion: 2, localReceiptId: receipt.id, submissionId: id,
            importId: "01ARZ3NDEKTSV4RRFFQ69G5FAV"), owner: "fixture-owner")
        XCTAssertFalse(try restarted.snapshot().requiresAuthenticationRecovery)
    }

    func testMismatchedSuccessCannotOverwriteExistingReceipt() throws {
        let folder = directory(); defer { try? FileManager.default.removeItem(at: folder) }
        let store = ReceiptStore(directory: folder); let saved = try store.save(resource)
        let id = try XCTUnwrap(store.snapshot().submissions.first?.id)
        _ = try store.begin(id, owner: "fixture-owner", now: now)
        XCTAssertThrowsError(try store.complete(ReceiptResponse(contractVersion: 1, localReceiptId: saved.receipt.id, submissionId: id, importId: "01ARZ3NDEKTSV4RRFFQ69G5FAV"), owner: "fixture-owner"))
        XCTAssertNil(try store.snapshot().records[0].importId)
    }
}
