import Foundation

/// 첫 실험의 후보 입력 규칙. 실제 YouTube Music 공유 검증 전에는 지원 보장이 아니다.
public struct SharedResource: Codable, Equatable, Sendable {
    public let provider: String
    public let resourceID: String

    var isValidExperimentResource: Bool {
        provider == "youtube_music" &&
        resourceID.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil
    }

    public init(provider: String, resourceID: String) {
        self.provider = provider
        self.resourceID = resourceID
    }
}

public enum ReceiptFailure: Error, LocalizedError {
    case unsupportedInput
    case inputReadFailed
    case inputTimedOut
    case ambiguousInput
    case sharedContainerUnavailable
    case unreadableStore
    case invalidResponse
    case storageFailed

    public var errorDescription: String? {
        switch self {
        case .inputReadFailed: "공유 입력을 읽지 못했어요. 음악 앱에서 다시 공유해 주세요."
        case .inputTimedOut: "공유 입력을 기다리는 시간이 지났어요. 닫고 다시 공유해 주세요."
        case .unsupportedInput: "이번 실험은 YouTube Music의 개별 곡 링크만 받습니다."
        case .ambiguousInput: "곡 링크가 여러 개예요. 한 곡만 공유해 주세요."
        case .sharedContainerUnavailable: "공유 저장 공간을 열 수 없어요. 앱의 서명 설정을 확인해 주세요."
        case .unreadableStore: "저장 기록을 읽을 수 없어요. 기존 기록을 덮어쓰지 않았습니다."
        case .invalidResponse: "서버 응답을 연결하지 못했어요. 기기 기록은 유지됩니다."
        case .storageFailed: "저장하지 못했어요. 공유 화면에서 다시 시도해 주세요."
        }
    }
}

public enum SharedInput {
    /// 원본 URL, 제목, 리소스 값 없이 입력 구조만 보여 준다.
    public static func inspection(_ input: String) -> String {
        guard input.utf8.count <= 16_384 else { return "입력이 너무 큽니다." }
        guard let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) else {
            return "입력 구조 검사 실패"
        }
        let matches = detector.matches(in: input, range: NSRange(input.startIndex..., in: input))
        if matches.isEmpty { return "링크 없음 · 부가 텍스트" }
        let shapes = matches.prefix(8).map { match -> String in
            guard let range = Range(match.range, in: input),
                  let parts = URLComponents(string: String(input[range])) else { return "주소 구조 확인 실패" }
            let knownHosts = ["music.youtube.com", "youtube.com", "www.youtube.com", "youtu.be"]
            let host = parts.host?.lowercased() ?? ""
            let hostLabel = knownHosts.contains(host) ? host : "기타 호스트"
            let pathLabel = parts.percentEncodedPath == "/watch" ? "/watch" : "다른 경로"
            let ids = (parts.queryItems ?? []).filter { $0.name == "v" }
            let length = ids.first?.value?.count ?? 0
            let schemeLabel = parts.scheme?.lowercased() == "https" ? "HTTPS" : "기타 방식"
            return "\(schemeLabel) · \(hostLabel) · \(pathLabel) · v \(ids.count)개, \(length)자"
        }
        return "링크 \(matches.count)개: " + shapes.joined(separator: " / ")
    }

    public static func normalize(_ inputs: [String]) throws -> SharedResource {
        guard !inputs.isEmpty, inputs.count <= 8,
              inputs.allSatisfy({ $0.utf8.count <= 16_384 }) else {
            throw ReceiptFailure.unsupportedInput
        }
        let detector = try NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue)
        var resources: [SharedResource] = []
        for input in inputs {
            let matches = detector.matches(in: input, range: NSRange(input.startIndex..., in: input))
            // 제목 등 링크가 없는 부가 텍스트는 곡 식별에 사용하지 않는다.
            // 아래에서 유효한 단일 리소스가 반드시 있어야 한다.
            if matches.isEmpty { continue }
            for match in matches {
                guard let range = Range(match.range, in: input) else { throw ReceiptFailure.unsupportedInput }
                let raw = String(input[range])
                guard let parts = URLComponents(string: raw),
                      parts.scheme?.lowercased() == "https",
                      parts.host?.lowercased() == "music.youtube.com",
                      parts.user == nil, parts.password == nil, parts.port == nil,
                      parts.percentEncodedPath == "/watch" else {
                    throw ReceiptFailure.unsupportedInput
                }
                let ids = (parts.queryItems ?? []).filter { $0.name == "v" }
                guard ids.count == 1, let resourceID = ids.first?.value,
                      resourceID.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil else {
                    throw ReceiptFailure.unsupportedInput
                }
                resources.append(SharedResource(provider: "youtube_music", resourceID: resourceID))
            }
        }
        guard let first = resources.first else { throw ReceiptFailure.unsupportedInput }
        guard resources.allSatisfy({ $0 == first }) else { throw ReceiptFailure.ambiguousInput }
        return first
    }
}
