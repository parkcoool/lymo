import Foundation

/// 가상 입력으로 실제 Swift 전송 코드와 로컬 Firebase 경계를 검사한다.
@main
struct TransportSmoke {
    @MainActor static func main() async throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("lymo-transport-\(UUID())")
        defer { try? FileManager.default.removeItem(at: folder) }
        let store = ReceiptStore(directory: folder)
        _ = try store.save(SharedResource(provider: "youtube_music", resourceID: "Fixture0001"))
        let server = try LocalServer()
        try await server.authenticate()
        let owner = server.owner
        guard let pending = try store.snapshot().submissions.first,
              let request = try store.begin(pending.id, owner: owner, now: Date()) else { fatalError("요청 준비 실패") }
        let response = try await server.submit(request)
        try store.complete(response, owner: owner)
        guard try await server.status(importId: response.importId) == "곡 확인 대기" else { fatalError("상태 확인 실패") }
        // 새 인스턴스의 키체인 복구와 실제 토큰 갱신을 검사한다.
        let restarted = try LocalServer()
        try await restarted.authenticate()
        guard restarted.owner == owner else { fatalError("소유자 복구 실패") }
        let repeated = try await restarted.submit(request)
        guard repeated.importId == response.importId else { fatalError("중복 접수 실패") }
        try store.beginDeletion(owner: owner)
        try await restarted.deletePersonalData()
        try store.finishDeletion(owner: owner)
        try restarted.forgetIdentity()
        guard try store.all().isEmpty else { fatalError("삭제 실패") }
        print("Swift 실제 전송·인증 복구·접수 조회·삭제 검사 통과")
    }
}
