// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "ReceiptCore",
    platforms: [.macOS(.v13), .iOS(.v17)],
    products: [.library(name: "ReceiptCore", targets: ["ReceiptCore"])],
    targets: [
        .target(name: "ReceiptCore"),
        .testTarget(name: "ReceiptCoreTests", dependencies: ["ReceiptCore"])
    ]
)
