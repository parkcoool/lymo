#!/usr/bin/env python3
"""연결된 실제 기기의 비식별 검증 요약을 읽는다. 원본 저장 파일은 읽지 않는다."""
import argparse
import json
import pathlib
import subprocess
import tempfile
from collections import Counter

parser = argparse.ArgumentParser()
parser.add_argument('--output', type=pathlib.Path)
args = parser.parse_args()
def device_command(command):
    result = subprocess.run(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if result.returncode:
        raise SystemExit('기기 검증 요약을 읽지 못했어요. 연결과 잠금 상태를 확인해 주세요.')
with tempfile.TemporaryDirectory(prefix='lymo-device-summary-') as temporary:
    directory = pathlib.Path(temporary)
    inventory = directory / 'devices.json'
    device_command(['xcrun', 'devicectl', 'list', 'devices', '--json-output', str(inventory)])
    devices = json.loads(inventory.read_text())['result']['devices']
    matches = [d for d in devices if d.get('hardwareProperties', {}).get('reality') == 'physical'
               and d.get('connectionProperties', {}).get('transportType') == 'wired']
    if len(matches) != 1:
        raise SystemExit('USB로 연결한 실제 기기를 하나만 남겨 주세요.')
    output = directory / 'summary.json'
    device_command(['xcrun', 'devicectl', 'device', 'copy', 'from', '--device', matches[0]['identifier'],
                    '--source', 'Library/Verification/receipt-summary.json', '--destination', str(output),
                    '--domain-type', 'appGroupDataContainer', '--domain-identifier', 'group.com.parkcoool.lymo.sharepoc'])
    data = output.read_bytes()
    summary = json.loads(data)
    if args.output:
        args.output.write_bytes(data)
        args.output.chmod(0o600)
    counts = Counter(s['state'] for s in summary['submissions'])
    retries = Counter(s['retryCount'] for s in summary['submissions'])
    print(json.dumps({'receiptCount': len(summary['receipts']), 'submissionCount': len(summary['submissions']),
                      'states': dict(counts), 'retryCounts': dict(retries)}, ensure_ascii=False))
