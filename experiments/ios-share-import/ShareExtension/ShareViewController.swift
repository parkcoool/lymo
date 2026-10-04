import UIKit
import SwiftUI
import UniformTypeIdentifiers

/// 공유 입력은 메모리에서만 읽는다. 원본 URL과 제공자 오류를 로그에 남기지 않는다.
@MainActor
final class ShareViewController: UIViewController {
    private let model = ShareModel()
    private var hasStarted = false

    override func viewDidLoad() {
        super.viewDidLoad()
        let host = UIHostingController(rootView: ShareView(model: model, finish: { [weak self] in
            self?.extensionContext?.completeRequest(returningItems: nil)
        }))
        addChild(host)
        view.addSubview(host.view)
        host.view.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            host.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            host.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            host.view.topAnchor.constraint(equalTo: view.topAnchor),
            host.view.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        host.didMove(toParent: self)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !hasStarted else { return }
        hasStarted = true
        Task { await receiveInput() }
    }

    private func receiveInput() async {
        let items = extensionContext?.inputItems as? [NSExtensionItem] ?? []
        let providers = items.flatMap { $0.attachments ?? [] }
        guard !providers.isEmpty, providers.count <= 8 else {
            model.fail(ReceiptFailure.unsupportedInput)
            return
        }
        var inputs: [String] = []
        var types: [String] = []
        do {
            for provider in providers {
                let type: String
                if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
                    type = UTType.url.identifier
                } else if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
                    type = UTType.plainText.identifier
                } else {
                    throw ReceiptFailure.unsupportedInput
                }
                types.append(type)
                let input = try await load(provider, type: type)
                inputs.append(input)
                model.inputSummaries.append(SharedInput.inspection(input))
            }
            model.inputTypes = types.joined(separator: ", ")
            model.resource = try SharedInput.normalize(inputs)
            model.message = "개별 곡 입력을 받았어요. 아래 종류와 리소스를 확인한 뒤 저장해 주세요."
            model.isLoading = false
        } catch {
            model.inputTypes = types.joined(separator: ", ")
            model.fail(error)
        }
    }

    private func load(_ provider: NSItemProvider, type: String) async throws -> String {
        try await withCheckedThrowingContinuation { continuation in
            let completion = InputCompletion(continuation)
            DispatchQueue.global().asyncAfter(deadline: .now() + 10) {
                completion.finish(.failure(ReceiptFailure.inputTimedOut))
            }
            provider.loadItem(forTypeIdentifier: type, options: nil) { item, error in
                if error != nil {
                    completion.finish(.failure(ReceiptFailure.inputReadFailed))
                } else if let url = item as? URL {
                    completion.finish(.success(url.absoluteString))
                } else if let text = item as? String {
                    completion.finish(.success(text))
                } else {
                    completion.finish(.failure(ReceiptFailure.unsupportedInput))
                }
            }
        }
    }
}

@MainActor
final class ShareModel: ObservableObject {
    @Published var inputTypes = "확인 중"
    @Published var inputSummaries: [String] = []
    @Published var resource: SharedResource?
    @Published var message = "공유 입력을 확인하고 있어요."
    @Published var isLoading = true
    @Published var result: SaveResult?

    func fail(_ error: Error) {
        message = error.localizedDescription
        isLoading = false
    }

    func save() {
        guard let resource, result == nil else { return }
        do {
            result = try SharedContainer.store().save(resource)
            message = result?.isDuplicate == true ? "이미 접수한 곡이에요. 같은 접수 번호를 유지했습니다." : "기기에 저장했어요. Lymo 공유 실험 앱을 직접 열어 확인해 주세요."
        } catch { fail(error) }
    }
}

struct ShareView: View {
    @ObservedObject var model: ShareModel
    let finish: () -> Void

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Text(model.message)
                    if model.isLoading { ProgressView() }
                }
                Section("이번 실험의 입력 확인") {
                    Text("입력 종류: \(model.inputTypes)")
                    ForEach(Array(model.inputSummaries.enumerated()), id: \.offset) { index, summary in
                        Text("입력 \(index + 1): \(summary)")
                    }
                    if let resource = model.resource {
                        Text("YouTube Music · 개별 리소스")
                        Text("리소스: \(resource.resourceID)")
                    }
                    Text("입력 수신 실험입니다. 곡 정보와 가사 일치는 아직 검증하지 않습니다.")
                        .foregroundStyle(.secondary)
                }
                if let result = model.result {
                    Section("기기 접수 번호") {
                        Text(result.receipt.id.uuidString).textSelection(.enabled)
                    }
                } else if model.resource != nil {
                    Button("기기에 저장하기") { model.save() }
                }
                Button("닫기") { finish() }
            }
            .navigationTitle("Lymo로 공유")
        }
    }
}

/// 제공자 응답과 시간 초과가 경합해도 continuation은 한 번만 완료한다.
private final class InputCompletion: @unchecked Sendable {
    private let lock = NSLock()
    private var continuation: CheckedContinuation<String, Error>?

    init(_ continuation: CheckedContinuation<String, Error>) { self.continuation = continuation }

    func finish(_ result: Result<String, Error>) {
        lock.lock()
        let pending = continuation
        continuation = nil
        lock.unlock()
        pending?.resume(with: result)
    }
}
