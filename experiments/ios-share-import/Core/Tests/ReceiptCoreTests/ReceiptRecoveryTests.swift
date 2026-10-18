import XCTest
@testable import ReceiptCore

/// 실제 파일을 다시 열어 실패 뒤의 번호·연결·삭제 경계를 확인한다.
final class ReceiptRecoveryTests: XCTestCase {
    private let resource = SharedResource(provider: "youtube_music", resourceID: "Fixture0001")
    private let owner = "fixture-owner"
    private let now = Date(timeIntervalSince1970: 1_800_000_000)
    private let importId = "01ARZ3NDEKTSV4RRFFQ69G5FAV"

    private func withDirectory(_ operation: (URL) throws -> Void) throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        try operation(folder)
    }

    func testOfflineRequestRestartsAndCompletesWithoutSpendingRetry() throws {
        try withDirectory { folder in
            let store = ReceiptStore(directory: folder)
            let receipt = try store.save(resource).receipt
            let id = try XCTUnwrap(store.snapshot().submissions.first?.id)
            _ = try store.begin(id, owner: owner, now: now)
            try store.fail(id, owner: owner, code: "network_timeout", now: now)
            _ = try XCTUnwrap(store.begin(id, owner: owner, now: now.addingTimeInterval(2)))
            try store.fail(id, owner: owner, code: "offline", now: now.addingTimeInterval(2))

            let restarted = ReceiptStore(directory: folder)
            let waiting = try XCTUnwrap(restarted.snapshot().submissions.first)
            XCTAssertEqual(waiting.id, id)
            XCTAssertEqual(waiting.state, .pending)
            XCTAssertEqual(waiting.retryCount, 0)
            let resumed = try XCTUnwrap(restarted.begin(id, owner: owner, now: now.addingTimeInterval(30)))
            XCTAssertEqual(resumed.localReceiptId, receipt.id)
            XCTAssertEqual(resumed.submissionId, id)
            try restarted.complete(ReceiptResponse(contractVersion: 2, localReceiptId: receipt.id,
                submissionId: id, importId: importId), owner: owner)
            let final = try ReceiptStore(directory: folder).snapshot()
            XCTAssertEqual(final.submissions.first?.state, .linked)
            XCTAssertEqual(final.submissions.first?.retryCount, 0)
            XCTAssertEqual(final.records.first?.importId, importId)
        }
    }

    func testPermanentAndUnknownErrorsKeepExistingLinkAndCannotBeRetried() throws {
        for code in ["unsupported_contract_version", "unsupported_provider", "invalid_resource",
                     "idempotency_conflict", "forbidden", "unknown_error", "future_error"] {
            try withDirectory { folder in
                let store = ReceiptStore(directory: folder)
                let receipt = try store.save(resource).receipt
                let first = try XCTUnwrap(store.snapshot().submissions.first?.id)
                _ = try store.begin(first, owner: owner, now: now)
                try store.complete(ReceiptResponse(contractVersion: 2, localReceiptId: receipt.id,
                    submissionId: first, importId: importId), owner: owner)
                _ = try store.save(resource)
                let next = try XCTUnwrap(store.snapshot().submissions.last?.id)
                _ = try store.begin(next, owner: owner, now: now)
                try store.fail(next, owner: owner, code: code, now: now)

                let restarted = ReceiptStore(directory: folder)
                try restarted.retry(next, owner: owner)
                XCTAssertNil(try restarted.begin(next, owner: owner, now: now.addingTimeInterval(100)))
                let journal = try restarted.snapshot()
                XCTAssertEqual(journal.records.count, 1, code)
                XCTAssertEqual(journal.records.first?.receipt.id, receipt.id, code)
                XCTAssertEqual(journal.records.first?.importId, importId, code)
                XCTAssertEqual(journal.submissions.first?.state, .linked, code)
                XCTAssertEqual(journal.submissions.last?.id, next, code)
                XCTAssertEqual(journal.submissions.last?.state, .action_required, code)
                XCTAssertEqual(journal.submissions.last?.errorCode, code)
                XCTAssertEqual(journal.submissions.last?.retryCount, 0, code)
            }
        }
    }

    func testInvalidSuccessNeverChangesPersistedLink() throws {
        try withDirectory { folder in
            let store = ReceiptStore(directory: folder)
            let receipt = try store.save(resource).receipt
            let first = try XCTUnwrap(store.snapshot().submissions.first?.id)
            _ = try store.begin(first, owner: owner, now: now)
            try store.complete(ReceiptResponse(contractVersion: 2, localReceiptId: receipt.id,
                submissionId: first, importId: importId), owner: owner)
            _ = try store.save(resource)
            let next = try XCTUnwrap(store.snapshot().submissions.last?.id)
            _ = try store.begin(next, owner: owner, now: now)
            let file = folder.appendingPathComponent("receipts-v2.json")
            let before = try Data(contentsOf: file)
            let responses = [
                ReceiptResponse(contractVersion: 1, localReceiptId: receipt.id, submissionId: next, importId: importId),
                ReceiptResponse(contractVersion: 2, localReceiptId: UUID(), submissionId: next, importId: importId),
                ReceiptResponse(contractVersion: 2, localReceiptId: receipt.id, submissionId: first, importId: importId),
                ReceiptResponse(contractVersion: 2, localReceiptId: receipt.id, submissionId: next, importId: "invalid"),
                ReceiptResponse(contractVersion: 2, localReceiptId: receipt.id, submissionId: next, importId: "01ARZ3NDEKTSV4RRFFQ69G5FAW")
            ]
            for response in responses {
                XCTAssertThrowsError(try store.complete(response, owner: owner))
                XCTAssertEqual(try Data(contentsOf: file), before)
            }
            XCTAssertThrowsError(try store.complete(ReceiptResponse(contractVersion: 2,
                localReceiptId: receipt.id, submissionId: next, importId: importId), owner: "another-owner"))
            XCTAssertEqual(try Data(contentsOf: file), before)
            // 본체 앱과 같이 잘못된 응답을 전송 중단 상태로 기록한다.
            try store.fail(next, owner: owner, code: "invalid_response", now: now)
            let restarted = ReceiptStore(directory: folder)
            try restarted.retry(next, owner: owner)
            XCTAssertNil(try restarted.begin(next, owner: owner, now: now))
            XCTAssertEqual(try restarted.snapshot().submissions.last?.state, .action_required)
            XCTAssertEqual(try restarted.snapshot().records.first?.importId, importId)
        }
    }

    func testDeletionBoundarySurvivesRestartAndRejectsLateResults() throws {
        try withDirectory { folder in
            let store = ReceiptStore(directory: folder)
            let receipt = try store.save(resource).receipt
            let id = try XCTUnwrap(store.snapshot().submissions.first?.id)
            _ = try store.begin(id, owner: owner, now: now)
            let response = ReceiptResponse(contractVersion: 2, localReceiptId: receipt.id,
                submissionId: id, importId: importId)
            try store.beginDeletion(owner: owner)
            let restarted = ReceiptStore(directory: folder)
            XCTAssertTrue(try restarted.snapshot().deletionPending)
            let file = folder.appendingPathComponent("receipts-v2.json")
            let before = try Data(contentsOf: file)
            XCTAssertNil(try restarted.begin(id, owner: owner, now: now))
            try restarted.retry(id, owner: owner)
            try restarted.fail(id, owner: owner, code: "service_unavailable", now: now)
            XCTAssertThrowsError(try restarted.complete(response, owner: owner))
            XCTAssertThrowsError(try restarted.save(resource))
            XCTAssertThrowsError(try restarted.finishDeletion(owner: "another-owner"))
            XCTAssertEqual(try Data(contentsOf: file), before)
            try restarted.finishDeletion(owner: owner)
            let cleared = ReceiptStore(directory: folder)
            XCTAssertThrowsError(try cleared.complete(response, owner: owner))
            XCTAssertTrue(try cleared.snapshot().records.isEmpty)
            XCTAssertTrue(try cleared.snapshot().submissions.isEmpty)
            XCTAssertEqual(try cleared.snapshot().deletedOwner, owner)
        }
    }

    func testChangedOwnerCannotRecoverOrCompleteOriginalRequest() throws {
        try withDirectory { folder in
            let store = ReceiptStore(directory: folder)
            let receipt = try store.save(resource).receipt
            let id = try XCTUnwrap(store.snapshot().submissions.first?.id)
            _ = try store.begin(id, owner: owner, now: now)
            try store.fail(id, owner: owner, code: "unauthenticated", now: now)
            let restarted = ReceiptStore(directory: folder)
            XCTAssertNil(try restarted.begin(id, owner: "another-owner", now: now))
            try restarted.retry(id, owner: "another-owner")
            XCTAssertThrowsError(try restarted.complete(ReceiptResponse(contractVersion: 2,
                localReceiptId: receipt.id, submissionId: id, importId: importId), owner: "another-owner"))
            let final = try ReceiptStore(directory: folder).snapshot()
            XCTAssertEqual(final.records.first?.owner, owner)
            XCTAssertNil(final.records.first?.importId)
            XCTAssertEqual(final.submissions.first?.id, id)
            XCTAssertEqual(final.submissions.first?.owner, owner)
            XCTAssertEqual(final.submissions.first?.state, .action_required)
            XCTAssertEqual(final.submissions.first?.errorCode, "owner_changed")
        }
    }
}
