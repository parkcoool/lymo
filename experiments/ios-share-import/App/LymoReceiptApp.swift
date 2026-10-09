import SwiftUI

@main
struct LymoReceiptApp: App {
    var body: some Scene {
        WindowGroup { ReceiptListView() }
    }
}

@MainActor
final class ReceiptListModel: ObservableObject {
    @Published var receipts: [LocalReceipt] = []
    @Published var message: String?
    @Published var submissions: [Submission] = []
    @Published var records: [ReceiptRecord] = []
    @Published var serverStatuses: [UUID: String] = [:]
    @Published var isRunning = false
    @Published var deletionPending = false
    @Published var verificationAvailable = true
    private var server: LocalServer?

    func reload() {
        do {
            let journal = try SharedContainer.store().snapshot()
            receipts = try SharedContainer.store().all()
            submissions = journal.submissions; records = journal.records; deletionPending = journal.deletionPending
            do { try SharedContainer.writeVerification(journal); verificationAvailable = true }
            catch { verificationAvailable = false }
            message = nil
        } catch { receipts = []; message = error.localizedDescription }
    }

    func sync(allowAuthenticationRecovery: Bool = false) async {
        guard !isRunning, !Task.isCancelled else { return }
        message = nil
        isRunning = true; defer { isRunning = false; let savedMessage = message; reload(); message = savedMessage }
        do {
            let store = try SharedContainer.store()
            let waitingJournal = try store.snapshot()
            if waitingJournal.requiresAuthenticationRecovery && !allowAuthenticationRecovery {
                message = "서버 인증을 복구해야 해요. 서버 연결 다시 확인을 눌러 주세요."
                return
            }
            if server == nil { server = try LocalServer() }
            guard let server else { return }
            try await server.authenticate()
            let journal = try store.snapshot()
            if journal.deletionPending {
                guard journal.deletedOwner == server.owner else { throw ServerFailure(code: "owner_changed") }
                try await server.deletePersonalData()
                try store.finishDeletion(owner: server.owner)
                try server.forgetIdentity(); serverStatuses = [:]
                return
            }
            if journal.deletedOwner == server.owner {
                try server.forgetIdentity(); try await server.authenticate()
            }
            for submission in try store.snapshot().submissions {
                guard !Task.isCancelled else { return }
                guard let request = try store.begin(submission.id, owner: server.owner, now: Date()) else { continue }
                reload()
                do {
                    let response = try await server.submit(request)
                    guard !Task.isCancelled else { return }
                    try store.complete(response, owner: server.owner)
                    reload()
                } catch {
                    guard !Task.isCancelled else { return }
                    let failure = error as? ServerFailure ?? ServerFailure(code: "invalid_response")
                    try store.fail(submission.id, owner: server.owner, code: failure.code, retryAfterSeconds: failure.retryAfterSeconds, now: Date())
                    if failure.code == "offline" || failure.code == "unauthenticated" { return }
                }
            }
            for record in try store.snapshot().records {
                guard !Task.isCancelled else { return }
                if record.owner == server.owner, let id = record.importId, serverStatuses[record.receipt.id] == nil {
                    serverStatuses[record.receipt.id] = try await server.status(importId: id)
                }
            }
        } catch { message = "서버 연결을 확인하지 못했어요. 기기 기록은 유지됩니다." }
    }

    func retry(_ id: UUID) async {
        guard !isRunning else { return }
        isRunning = true
        defer { isRunning = false }
        do {
            if server == nil { server = try LocalServer() }
            guard let server else { return }
            try await server.authenticate()
            try SharedContainer.store().retry(id, owner: server.owner)
            isRunning = false
            await sync()
        } catch { message = "재시도를 시작하지 못했어요. 기기 기록은 유지됩니다." }
    }

    func delete() async {
        guard !isRunning else { return }
        isRunning = true
        defer { isRunning = false }
        do {
            if server == nil { server = try LocalServer() }
            guard let server else { return }
            try await server.authenticate()
            try SharedContainer.store().beginDeletion(owner: server.owner)
            isRunning = false
            await sync()
        } catch { message = "삭제를 완료하지 못했어요. 서버 연결 후 다시 확인해 주세요." }
    }
}

struct ReceiptListView: View {
    @StateObject private var model = ReceiptListModel()
    @State private var showsDeleteConfirmation = false
    @Environment(\.scenePhase) private var scenePhase

    private func stateLabel(_ state: LinkState) -> String {
        switch state {
        case .pending: "접수 대기"
        case .sending: "서버로 보내는 중"
        case .retry_wait: "재시도 대기"
        case .linked: "서버 접수 확인됨"
        case .action_required: "확인이 필요해요"
        }
    }
    private func errorLabel(_ code: String?) -> String {
        switch code {
        case "owner_changed": "계정이 달라졌어요. 기존 기록을 다른 계정으로 보내지 않습니다."
        case "invalid_resource", "unsupported_provider": "지원하는 곡을 다시 공유해 주세요."
        case "forbidden": "이 계정으로 기록을 연결할 수 없어요."
        default: "접수를 완료하지 못했어요. 기기 기록은 유지됩니다."
        }
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Text("YouTube Music에서 한 곡을 공유한 뒤 이 앱을 직접 열어 주세요.")
                    Text("기기 기록을 Mac의 실험 서버에 연결합니다. 곡 정보와 가사는 아직 확인하지 않습니다.")
                        .foregroundStyle(.secondary)
                }
                Section("공유 저장 공간") {
                    if let message = model.message {
                        Label(message, systemImage: "exclamationmark.triangle")
                    } else {
                        Label("접근 가능 · \(model.receipts.count)개 기록", systemImage: "checkmark.circle")
                    }
                    Button("기록 다시 불러오기") { model.reload() }
                }
                Section("서버 연결") {
                    if !model.verificationAvailable { Text("검증 요약을 저장하지 못했어요.") }
                    Text(model.deletionPending ? "삭제를 마무리하는 중이에요. 새 공유는 잠시 중단됩니다." : "앱이 열린 동안 접수 요청을 보냅니다.")
                    Button("서버 연결 다시 확인") { Task { await model.sync(allowAuthenticationRecovery: true) } }.disabled(model.isRunning)
                    Button("실험 공유 기록 삭제", role: .destructive) { showsDeleteConfirmation = true }.disabled(model.isRunning)
                }
                Section("기기에 접수한 곡") {
                    if model.receipts.isEmpty, model.message == nil {
                        Text("아직 접수한 곡이 없어요.")
                    }
                    ForEach(model.receipts) { receipt in
                        VStack(alignment: .leading, spacing: 8) {
                            Text("YouTube Music · 실험 입력")
                            Text("리소스: \(receipt.resource.resourceID)")
                            Text("기기 접수 번호: \(receipt.id.uuidString)")
                                .font(.caption).textSelection(.enabled)
                            if let record = model.records.first(where: { $0.receipt.id == receipt.id }), let importId = record.importId {
                                Text("서버 접수 번호: \(importId)").font(.caption).textSelection(.enabled)
                                Text(model.serverStatuses[receipt.id] ?? "서버 접수됨 · 곡 상태 확인 필요")
                            }
                            ForEach(model.submissions.filter { $0.localReceiptId == receipt.id }.reversed()) { submission in
                                Text(stateLabel(submission.state)).font(.caption)
                                Text("자동 재시도: \(submission.retryCount)/3").font(.caption)
                                if submission.state == .action_required {
                                    Text(errorLabel(submission.errorCode)).font(.caption)
                                    if ["network_timeout", "service_unavailable", "rate_limited", "retry_exhausted"].contains(submission.errorCode ?? "") {
                                        Button("접수 다시 시도") { Task { await model.retry(submission.id) } }.disabled(model.isRunning)
                                    }
                                }
                            }
                            Text(receipt.receivedAt, format: .dateTime.year().month().day().hour().minute().second())
                                .font(.caption).foregroundStyle(.secondary)
                        }.padding(.vertical, 4)
                    }
                }
            }
            .navigationTitle("Lymo 공유 실험")
            .task(id: scenePhase) {
                model.reload()
                guard scenePhase == .active else { return }
                while !Task.isCancelled {
                    await model.sync()
                    do { try await Task.sleep(for: .seconds(2)) } catch { return }
                }
            }
            .confirmationDialog("기기와 실험 서버의 공유 기록을 삭제할까요?", isPresented: $showsDeleteConfirmation, titleVisibility: .visible) {
                Button("공유 기록 삭제", role: .destructive) { Task { await model.delete() } }
            }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active { model.reload() }
            }
        }
    }
}
