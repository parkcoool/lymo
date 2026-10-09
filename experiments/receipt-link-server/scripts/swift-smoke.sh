#!/bin/sh
set -eu
experiment_root=$(CDPATH= cd -- "$(dirname -- "$0")/../../ios-share-import" && pwd)
smoke_directory=$(mktemp -d "${TMPDIR:-/tmp}/lymo-swift-smoke.XXXXXX")
trap 'rm -rf "$smoke_directory"' EXIT
swiftc -parse-as-library "$experiment_root"/Core/Sources/ReceiptCore/*.swift \
  "$experiment_root/App/LocalServer.swift" "$experiment_root/scripts/transport-smoke.swift" \
  -o "$smoke_directory/transport-smoke"
"$smoke_directory/transport-smoke"
