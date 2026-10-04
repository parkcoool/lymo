import XCTest
@testable import ReceiptCore

final class ReceiptCoreTests: XCTestCase {
    private let firstURL = "https://music.youtube.com/watch?v=Fixture0001"

    func testNormalizedResourceIgnoresTrackingAndContext() throws {
        let direct = try SharedInput.normalize([firstURL])
        let text = try SharedInput.normalize(["가상 곡 \(firstURL)&si=synthetic&list=example"])
        XCTAssertEqual(direct, text)
        XCTAssertEqual(direct.resourceID, "Fixture0001")
    }

    func testRejectsUntrustedAndAmbiguousInputs() {
        let invalid = [
            "http://music.youtube.com/watch?v=Fixture0001",
            "https://music.youtube.com.evil.test/watch?v=Fixture0001",
            "https://music.youtube.com@evil.test/watch?v=Fixture0001",
            "https://name@music.youtube.com/watch?v=Fixture0001",
            "https://music.youtube.com:8443/watch?v=Fixture0001",
            "https://music.youtube.com/playlist?list=synthetic",
            "https://music.youtube.com/watch?v=short",
            "https://music.youtube.com/watch?v=Fixture0001&v=Fixture0002",
            "https://youtube.com/watch?v=Fixture0001",
            "링크 없는 텍스트"
        ]
        for input in invalid { XCTAssertThrowsError(try SharedInput.normalize([input]), input) }
        XCTAssertThrowsError(try SharedInput.normalize([firstURL, "https://music.youtube.com/watch?v=Fixture0002"]))
        XCTAssertEqual(try SharedInput.normalize(["가상 곡 제목", firstURL]).resourceID, "Fixture0001")
        XCTAssertThrowsError(try SharedInput.normalize([String(repeating: "x", count: 16_385)]))
        XCTAssertEqual(try SharedInput.normalize([firstURL, firstURL]).resourceID, "Fixture0001")
    }

    func testRestartAndDuplicatePreserveReceipt() throws {
        let directory = temporaryDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let resource = try SharedInput.normalize([firstURL])
        let initial = try ReceiptStore(directory: directory).save(resource)
        XCTAssertFalse(initial.isDuplicate)
        let restored = ReceiptStore(directory: directory)
        XCTAssertEqual(try restored.all(), [initial.receipt])
        let duplicate = try restored.save(resource)
        XCTAssertTrue(duplicate.isDuplicate)
        XCTAssertEqual(duplicate.receipt.id, initial.receipt.id)
        XCTAssertEqual(try restored.all().count, 1)
        let contents = try String(contentsOf: directory.appendingPathComponent("receipts-v1.json"), encoding: .utf8)
        XCTAssertFalse(contents.contains("https://"))
    }

    func testCorruptStoreIsNeverOverwritten() throws {
        let directory = temporaryDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let file = directory.appendingPathComponent("receipts-v1.json")
        let original = Data("corrupt fixture".utf8)
        try original.write(to: file)
        let store = ReceiptStore(directory: directory)
        XCTAssertThrowsError(try store.all())
        XCTAssertThrowsError(try store.save(try SharedInput.normalize([firstURL])))
        XCTAssertEqual(try Data(contentsOf: file), original)
    }

    func testInspectionDoesNotExposeURLValuesOrTitle() {
        let summary = SharedInput.inspection(firstURL + "&si=private-token")
        XCTAssertTrue(summary.contains("music.youtube.com"))
        XCTAssertTrue(summary.contains("v 1개, 11자"))
        XCTAssertFalse(summary.contains("Fixture0001"))
        XCTAssertFalse(summary.contains("private-token"))
        XCTAssertFalse(summary.contains("https://"))
        XCTAssertEqual(SharedInput.inspection("개인 곡 제목"), "링크 없음 · 부가 텍스트")
    }

    func testInvalidResourceCannotPoisonExistingStore() throws {
        let directory = temporaryDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let store = ReceiptStore(directory: directory)
        let initial = try store.save(try SharedInput.normalize([firstURL]))
        XCTAssertThrowsError(try store.save(SharedResource(provider: "unknown", resourceID: "Fixture0002")))
        XCTAssertThrowsError(try store.save(SharedResource(provider: "youtubeMusicExperiment", resourceID: "../file")))
        XCTAssertEqual(try store.all(), [initial.receipt])
    }

    func testConcurrentWritersDeduplicate() throws {
        let directory = temporaryDirectory()
        defer { try? FileManager.default.removeItem(at: directory) }
        let resource = try SharedInput.normalize([firstURL])
        DispatchQueue.concurrentPerform(iterations: 32) { _ in
            do { _ = try ReceiptStore(directory: directory).save(resource) }
            catch { XCTFail("동시 저장 실패") }
        }
        XCTAssertEqual(try ReceiptStore(directory: directory).all().count, 1)
    }

    private func temporaryDirectory() -> URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("lymo-receipt-test-\(UUID())")
    }
}
