import Foundation
import Security

struct ServerFailure: Error {
    let code: String
    var retryAfterSeconds: Int? = nil
}
private struct EmulatorIdentity: Codable {
    let localId: String
    let refreshToken: String
}

/// 익명 인증 정보는 본체 앱의 키체인에만 보관한다. 공유 확장은 인증하지 않는다.
@MainActor
final class LocalServer {
    private let host: String
    private let deviceKey: String?
    private let session: URLSession
    private let service = "com.parkcoool.lymo.sharepoc.emulator-auth"
    private var identity: EmulatorIdentity?
    private(set) var owner = ""
    private var token = ""
    private var tokenValidUntil = Date.distantPast

    init() throws {
        if Bundle.main.object(forInfoDictionaryKey: "LymoDeviceGateway") as? String == "YES" {
            guard let key = Bundle.main.object(forInfoDictionaryKey: "LymoDeviceKey") as? String,
                  key.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else { throw ServerFailure(code: "configuration_required") }
            deviceKey = key
        } else { deviceKey = nil }
        host = Bundle.main.object(forInfoDictionaryKey: "LymoServerHost") as? String ?? "localhost"
        guard host == "localhost" || host == "127.0.0.1" ||
                (host.hasSuffix(".local") && host.range(of: "^[A-Za-z0-9-]+\\.local$", options: .regularExpression) != nil) else {
            throw ServerFailure(code: "configuration_required")
        }
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 10
        config.httpCookieStorage = nil
        session = URLSession(configuration: config, delegate: LocalOnlyRedirectDelegate(), delegateQueue: nil)
    }

    func authenticate() async throws {
        if tokenValidUntil > Date(), !token.isEmpty { return }
        if identity == nil { identity = try loadIdentity() }
        if let saved = identity {
            let data = try await request(port: 9099, path: "/securetoken.googleapis.com/v1/token?key=demo-key", method: "POST",
                                         body: try JSONSerialization.data(withJSONObject: ["grant_type": "refresh_token", "refresh_token": saved.refreshToken]))
            guard let result = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let refreshed = result["id_token"] as? String, let uid = result["user_id"] as? String,
                  let refresh = result["refresh_token"] as? String, uid == saved.localId else { throw ServerFailure(code: "unauthenticated") }
            try saveIdentity(EmulatorIdentity(localId: uid, refreshToken: refresh))
            owner = uid; token = refreshed; tokenValidUntil = Date().addingTimeInterval(3000)
        } else {
            let data = try await request(port: 9099, path: "/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key", method: "POST",
                                         body: Data("{\"returnSecureToken\":true}".utf8))
            guard let result = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let uid = result["localId"] as? String, let refresh = result["refreshToken"] as? String,
                  let signedToken = result["idToken"] as? String else { throw ServerFailure(code: "unauthenticated") }
            try saveIdentity(EmulatorIdentity(localId: uid, refreshToken: refresh))
            owner = uid; token = signedToken; tokenValidUntil = Date().addingTimeInterval(3000)
        }
    }

    func submit(_ receipt: ReceiptRequest) async throws -> ReceiptResponse {
        let data = try await request(port: 5001, path: "/demo-lymo-receipt/us-central1/receipts/v2/receipts", method: "POST", body: JSONEncoder().encode(receipt), authenticated: true)
        do { return try JSONDecoder().decode(ReceiptResponse.self, from: data) }
        catch { throw ServerFailure(code: "invalid_response") }
    }

    func status(importId: String) async throws -> String {
        let data = try await request(port: 5001, path: "/demo-lymo-receipt/us-central1/receipts/v2/imports/" + importId, method: "GET", authenticated: true)
        guard let result = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              result["contractVersion"] as? Int == 2, result["importId"] as? String == importId,
              result["status"] as? String == "awaiting_resolution" else { throw ServerFailure(code: "invalid_response") }
        return "곡 확인 대기"
    }

    func deletePersonalData() async throws {
        _ = try await request(port: 5001, path: "/demo-lymo-receipt/us-central1/receipts/v2/personal-data", method: "DELETE", authenticated: true)
    }

    func forgetIdentity() throws {
        let result = SecItemDelete(keychainQuery() as CFDictionary)
        guard result == errSecSuccess || result == errSecItemNotFound else { throw ServerFailure(code: "credential_storage_failed") }
        identity = nil; owner = ""; token = ""
    }

    private func request(port: Int, path: String, method: String, body: Data? = nil, authenticated: Bool = false) async throws -> Data {
        guard let url = URL(string: "http://\(host):\(deviceKey == nil ? port : 5443)\(path)") else { throw ServerFailure(code: "configuration_required") }
        var request = URLRequest(url: url); request.httpMethod = method; request.httpBody = body
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let deviceKey { request.setValue(deviceKey, forHTTPHeaderField: "X-Lymo-Device-Key") }
        if authenticated { request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        do {
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse else { throw ServerFailure(code: "invalid_response") }
            guard (200..<300).contains(http.statusCode) else {
                let result = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
                let code = result?["code"] as? String ?? (port == 9099 ? "unauthenticated" : "unknown_error")
                let retry = result?["retryAfterSeconds"] as? Int
                if code == "unauthenticated" { tokenValidUntil = .distantPast }
                throw ServerFailure(code: code, retryAfterSeconds: retry)
            }
            return data
        } catch let error as URLError {
            throw ServerFailure(code: error.code == .notConnectedToInternet ? "offline" : error.code == .timedOut ? "network_timeout" : "service_unavailable")
        }
    }

    private func keychainQuery() -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: host]
    }
    private func loadIdentity() throws -> EmulatorIdentity? {
        var query = keychainQuery(); query[kSecReturnData as String] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data else { throw ServerFailure(code: "credential_storage_failed") }
        do { return try JSONDecoder().decode(EmulatorIdentity.self, from: data) }
        catch { throw ServerFailure(code: "credential_storage_failed") }
    }
    private func saveIdentity(_ value: EmulatorIdentity) throws {
        let data = try JSONEncoder().encode(value)
        let result = SecItemUpdate(keychainQuery() as CFDictionary, [kSecValueData as String: data] as CFDictionary)
        if result == errSecItemNotFound {
            var query = keychainQuery(); query[kSecValueData as String] = data
            query[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            guard SecItemAdd(query as CFDictionary, nil) == errSecSuccess else { throw ServerFailure(code: "credential_storage_failed") }
        } else if result != errSecSuccess { throw ServerFailure(code: "credential_storage_failed") }
        identity = value
    }
}

/// 다른 주소로 자동 이동하지 않는다. 인증 정보를 로컬 실험 경계 안에 둔다.
private final class LocalOnlyRedirectDelegate: NSObject, URLSessionTaskDelegate, Sendable {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
