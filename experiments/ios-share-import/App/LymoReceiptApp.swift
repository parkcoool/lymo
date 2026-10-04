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

    func reload() {
        do {
            receipts = try SharedContainer.store().all()
            message = nil
        } catch {
            receipts = []
            message = error.localizedDescription
        }
    }
}

struct ReceiptListView: View {
    @StateObject private var model = ReceiptListModel()
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Text("YouTube Music에서 한 곡을 공유한 뒤 이 앱을 직접 열어 주세요.")
                    Text("기기 저장·복구 실험입니다. 곡 정보와 가사는 아직 확인하지 않습니다.")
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
                            Text(receipt.receivedAt, format: .dateTime.year().month().day().hour().minute().second())
                                .font(.caption).foregroundStyle(.secondary)
                        }.padding(.vertical, 4)
                    }
                }
            }
            .navigationTitle("Lymo 공유 실험")
            .task { model.reload() }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active { model.reload() }
            }
        }
    }
}
