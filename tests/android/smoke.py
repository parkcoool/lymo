"""Exercise the real Lymo development client on a disposable demo emulator."""
import hashlib
import json
import os
from pathlib import Path
import re
import select
import subprocess
import sys
import tempfile
import time
import xml.etree.ElementTree as ET

HERE = Path(__file__).resolve().parent
APP = "com.parkcool.lymoapp"
FIXTURE = "test.lymo.session"
OBSERVER = "test.lymo.observer"
LISTENER = APP + "/expo.modules.medianotificationlistener.MediaNotificationListenerService"
URL = "lymoapp://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081"


def run(*args, timeout=40):
    return subprocess.check_output(args, timeout=timeout, text=True).strip()


def adb(*args):
    return run("adb", "-s", serial, *args)


def shell(*args):
    return adb("shell", *args)


def check_install(apk):
    if not re.fullmatch(r"emulator-\d+", serial) or shell("getprop", "ro.kernel.qemu") != "1":
        raise SystemExit("Only a disposable Android emulator is supported.")
    if not shell("run-as", APP, "pwd").endswith("/" + APP):
        raise SystemExit("Install the debug APK first.")
    tools = Path(os.environ["ANDROID_HOME"]) / "build-tools" / os.getenv("ANDROID_BUILD_TOOLS", "36.0.0")
    resources = run(tools / "aapt2", "dump", "resources", apk)
    if not re.search(r'string/project_id\s+\(\) "demo-lymo"', resources):
        raise SystemExit("Expected the demo-lymo project.")
    base = shell("pm", "path", APP).splitlines()[0].removeprefix("package:")
    with apk.open("rb") as stream:
        digest = hashlib.sha256()
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    if shell("sha256sum", base).split()[0] != digest.hexdigest():
        raise SystemExit("The emulator must already be running the supplied demo APK.")
    if shell("pm", "list", "packages", FIXTURE):
        raise SystemExit("Use a clean emulator without the media fixture.")


def nodes(package=APP):
    raw = adb("exec-out", "uiautomator", "dump", "/dev/tty")
    if "</hierarchy>" not in raw:
        return []
    root = ET.fromstring(raw.split("</hierarchy>")[0] + "</hierarchy>")
    return [n for n in root.iter("node") if n.get("package") == package]


def wait_for(label, *, tap=False, alternatives=(), selected=False, package=APP):
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        screen = nodes(package)
        for value in (label, *alternatives):
            matches = [n for n in screen if value in (n.get("text"), n.get("content-desc"))
                       and n.get("enabled") == "true" and (not selected or n.get("selected") == "true")]
            if not matches:
                continue
            if tap:
                choices = [n for n in matches if n.get("clickable") == "true"] or matches
                if len(choices) != 1:
                    raise RuntimeError("Ambiguous target: " + value)
                x, y, right, bottom = map(int, re.findall(r"\d+", choices[0].get("bounds")))
                shell("input", "tap", str((x + right) // 2), str((y + bottom) // 2))
            return value
    raise RuntimeError("Expected Lymo control or text: " + label)


def stats():
    return json.loads(run("node", HERE / "stats.mjs"))


def expect_count(field, count):
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        if stats()[field] == count:
            return
        time.sleep(0.3)
    raise RuntimeError(f"Expected {field} = {count} in the demo database")


def start():
    shell("am", "force-stop", APP)
    shell("am", "start", "-W", "-a", "android.intent.action.VIEW", "-d", URL, APP)


def clock(position, paused=True):
    shell("am", "start", "-W", "-n", FIXTURE + "/.SessionActivity",
          "--ei", "position", str(position), "--ez", "paused", str(paused).lower())


def pick_moon():
    # Use the ranked list so the selected song need not be in the first viewport.
    wait_for("가사 연동하기", alternatives=("가사 보기",))
    for _ in range(4):
        if any(n.get("content-desc") == "인기 곡 전체 보기" for n in nodes()):
            break
        screen = shell("wm", "size").split()[-1]
        width, height = map(int, screen.split("x"))
        shell("input", "swipe", str(width // 2), str(3 * height // 4), str(width // 2), str(height // 3), "380")
    wait_for("인기 곡 전체 보기", tap=True)
    wait_for("1위, 달빛 산책, 예시 가수", tap=True,
             alternatives=tuple(f"{rank}위, 달빛 산책, 예시 가수" for rank in range(2, 5)))


def sync_menu():
    pick_moon()
    wait_for("설정 열기", tap=True)
    wait_for("곡별 가사 싱크", tap=True)


def exercise():
    before = stats()
    clock(0)
    start()
    sync_menu()
    wait_for("0.0초 원래 시간에 표시")
    wait_for("가사를 0.1초 앞당기기", tap=True)
    wait_for("0.1초 앞당겨 표시")
    start()
    sync_menu()
    wait_for("0.1초 앞당겨 표시")
    wait_for("원래대로", tap=True)
    wait_for("0.0초 원래 시간에 표시")
    print("PASS  Lyric offset across app restart and reset", flush=True)

    start()
    pick_moon()
    wait_for("좋아요", tap=True)
    wait_for("좋아요 취소")
    expect_count("favoriteCount", before["favoriteCount"] + 1)
    wait_for("좋아요 취소", tap=True)
    wait_for("좋아요")
    expect_count("favoriteCount", before["favoriteCount"])
    print("PASS  Favorite, undo and server totals", flush=True)

    wait_for("뒤로 가기", tap=True)
    wait_for("가사 연동하기", tap=True)
    choice = wait_for("알림 없이 연동", alternatives=("My shadow waits by the railing",))
    if choice == "알림 없이 연동":
        wait_for(choice, tap=True)
    wait_for("My shadow waits by the railing", selected=True)
    wait_for("돌려받을 수 있게 잠시 빌려주다")
    clock(8000, paused=False)
    wait_for("이모지 반응", tap=True)
    wait_for("🔥 반응 보내기", tap=True)
    expect_count("reactions", before["reactions"] + 1)
    clock(31000)
    wait_for("One window glows across the water", selected=True)
    wait_for("물 건너 창문 하나가 빛나")
    if any(n.get("content-desc") == "이모지 반응" for n in nodes()):
        raise RuntimeError("Reaction button is still active after pause")
    print("PASS  Device session, lyrics, reaction, seek and pause", flush=True)


def exercise_scroll():
    """Alternate flings and seeks while the current-line affordance comes and goes."""
    clock(0)
    start()
    wait_for("가사 연동하기", tap=True, alternatives=("가사 보기",))
    width, height = map(int, shell("wm", "size").split()[-1].split("x"))
    response = wait_for("가사에서 찾기", alternatives=("알림 없이 연동", "곡 이야기 알림"))
    if response != "가사에서 찾기":
        if response != "알림 없이 연동":
            shell("input", "swipe", str(width // 2), str(height * 3 // 4),
                  str(width // 2), str(height // 3), "340")
        wait_for("알림 없이 연동", tap=True)
    follow = "재생 중인 가사 따라가기"
    wait_for(follow)
    pid = shell("pidof", APP)

    def check_focus():
        focused = next((s for s in shell("dumpsys", "window").splitlines() if "mCurrentFocus=" in s), "")
        if APP + "/" not in focused or not pid or shell("pidof", APP) != pid:
            raise RuntimeError("Lymo lost focus or restarted during playback")

    def read_follow(wanted=None):
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline:
            check_focus()
            switches = [n for n in nodes() if n.get("content-desc") == follow and n.get("checkable") == "true"]
            if len(switches) > 1:
                raise RuntimeError("Ambiguous follow switch in the live player")
            if switches and switches[0].get("checked") in ("true", "false"):
                current = switches[0].get("checked") == "true"
                if wanted is None or current == wanted:
                    return current
            time.sleep(.15)
        raise RuntimeError(f"Expected one checkable follow switch in state {wanted}")

    def set_follow(wanted):
        if read_follow() != wanted:
            wait_for(follow, tap=True)
            read_follow(wanted)

    def swipe(up, duration):
        check_focus()
        low, high = str(int(height * .785)), str(int(height * .23))
        start_y, end_y = (low, high) if up else (high, low)
        shell("input", "swipe", str(width // 2), start_y, str(width // 2), end_y, str(duration))

    set_follow(True)
    wait_for("My shadow waits by the railing", selected=True)

    # Exercise both sides of the album collapse while a paused session keeps
    # the first line selected. Android must keep the same native list alive
    # when FlashList begins or stops maintaining the visible row.
    for _ in range(3):
        for _ in range(5):
            swipe(False, 275)
            if any(n.get("content-desc") == "표지에서 곡 정보 보기" for n in nodes()):
                break
        else:
            raise RuntimeError("Could not return to the full album header")
        check_focus()
        swipe(True, 320)
        wait_for("곡 정보 보기, 달빛 산책")
        check_focus()
    set_follow(False)
    set_follow(True)
    wait_for("My shadow waits by the railing", selected=True)
    print("PASS  Album header collapses and expands three times in the same player", flush=True)

    set_follow(False)
    swipe(True, 210)
    wait_for("현재 가사로 이동", tap=True)
    wait_for("My shadow waits by the railing", selected=True)
    clock(8000)
    wait_for("I lend the river my last worry", selected=True)
    read_follow(False)
    check_focus()
    print("PASS  A one-off jump with follow off keeps the next lyric highlighted", flush=True)
    clock(0)
    set_follow(True)
    wait_for("My shadow waits by the railing", selected=True)
    clock(500, paused=False)
    wait_for("이모지 반응")
    for _ in range(3):
        swipe(True, 260)
        time.sleep(.4)
        controls = {n.get("content-desc", "").split(",")[0]: n for n in nodes() if n.get("clickable") == "true"}
        if "현재 가사로 이동" in controls and "이모지 반응" in controls:
            break
    else:
        raise RuntimeError("Could not scroll away from the playing line")
    # UIAutomator clips bounds to the display. Reject a partially visible
    # target if the remaining tappable area is smaller than its design size.
    density = int(shell("wm", "density").split()[-1])
    right = 0
    for label in ("재생 중인 가사 따라가기", "현재 가사로 이동", "이모지 반응"):
        left, top, end, bottom = map(int, re.findall(r"\d+", controls[label].get("bounds")))
        minimum = int((50 if label == "이모지 반응" else 48) * density / 160)
        if not (right <= left < end <= width and 0 <= top < bottom <= height
                and min(end - left, bottom - top) >= minimum):
            raise RuntimeError("Overlapping or undersized playback control: " + label)
        right = end
    check_focus()
    wait_for("현재 가사로 이동", tap=True)
    print("PASS  Follow switch, return button and reaction occupy distinct bounds", flush=True)

    for cycle, position in enumerate((1400, 4100, 52000, 24000) * 2):
        check_focus()
        clock(position, paused=False)
        time.sleep(.45)
        for i, duration in enumerate((365, 212, 217, 150, 332, 160, 187, 214) * 2):
            swipe(i % 8 in (0, 1, 2, 4), duration)
            time.sleep((1.12, .63, .15, .27, .01, .01, .35, .49)[i % 8])
        check_focus()
        print(f"  {16 * (cycle + 1)} / 128", flush=True)
    wait_for("이모지 반응")
    wait_for("가사에서 찾기")
    check_focus()
    print("PASS  Same player and process after 128 flings and 8 seeks", flush=True)

    # Follow can be suspended by a drag. Re-arm it before verifying two
    # distinct selected lines, so stale controls alone cannot pass the test.
    clock(0)
    set_follow(False)
    set_follow(True)
    wait_for("My shadow waits by the railing", selected=True)
    check_focus()
    clock(31000)
    wait_for("One window glows across the water", selected=True)
    check_focus()
    print("PASS  Selected lines changed after resuming follow and seeking", flush=True)


def exercise_opening(queued):
    # A paused first line still starts auto-follow when it enters the viewport.
    clock(0)
    start()
    wait_for("가사 연동하기")
    args = ["node", HERE / "opening.mjs"] + (["--queued"] if queued else [])
    with subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as fixture:
        try:
            if not select.select([fixture.stdout], [], [], 20)[0] or fixture.stdout.readline().strip() != "READY":
                raise RuntimeError("Opening fixture did not start")
            wait_for("가사 연동하기", tap=True)
            begin = time.monotonic()
            fixture.stdin.write("GO\n")
            fixture.stdin.flush()
            if not select.select([fixture.stdout], [], [], 6)[0]:
                raise RuntimeError("No local opening")
            expected = "queued" if queued else "published"
            if fixture.stdout.readline().strip() != expected:
                raise RuntimeError("Unexpected opening state")
            # Capture two visible samples. A single accessibility snapshot may
            # miss a frame change, while uiautomator dump waits for animations.
            time.sleep(1.2)
            result = shell("am", "instrument", "-w", OBSERVER + "/.OpeningCheck")
            elapsed = time.monotonic() - begin
            if "openingVisible=true" not in result or elapsed >= 9:
                raise RuntimeError(f"Opening is off screen or late ({expected}, {elapsed:.1f}s): {result}")
        finally:
            fixture.stdin.close()
            if fixture.wait(timeout=50):
                raise RuntimeError("Opening fixture failed")
    wait_for("My shadow waits by the railing", selected=True)
    wait_for("돌려받을 수 있게 잠시 빌려주다")
    print(f"PASS  {expected} sentence seen by {elapsed:.1f}s and full story restored", flush=True)


def insight_prefs():
    xml = shell("run-as", APP, "cat", "shared_prefs/lymo_media_insight.xml")
    return {entry.get("name"): entry.get("value", entry.text) for entry in ET.fromstring(xml)}


def expect_consent(enabled):
    deadline = time.monotonic() + 8
    while time.monotonic() < deadline:
        if insight_prefs().get("insightConsentV1") == str(enabled).lower():
            return
        time.sleep(0.2)
    raise RuntimeError(f"Expected persisted insight consent = {enabled}")


def open_insight_settings():
    start()
    wait_for("설정 열기", tap=True)
    wait_for("인사이트 알림", tap=True)


def has_listener_access():
    return LISTENER in shell("settings", "get", "secure", "enabled_notification_listeners").split(":")


def set_listener_access(enabled):
    shell("cmd", "notification", "allow_listener" if enabled else "disallow_listener", LISTENER)
    deadline = time.monotonic() + 8
    while time.monotonic() < deadline:
        if has_listener_access() == enabled:
            return
        time.sleep(0.2)
    raise RuntimeError(f"Expected notification listener access = {enabled}")


def exercise_notification():
    permission = "android.permission.POST_NOTIFICATIONS"
    if int(shell("getprop", "ro.build.version.sdk")) < 33:
        raise SystemExit("The optional notification check requires a fresh API 33+ emulator.")
    prefs = insight_prefs()
    if "sentTrack" in prefs or "missTrack" in prefs or prefs.get("insightConsentV1") == "true":
        raise SystemExit("Use a fresh demo client with insights off and no previous notification history.")
    granted = permission + ": granted=true" in shell("dumpsys", "package", APP)
    restore_consent = False
    try:
        if not granted:
            shell("pm", "grant", APP, permission)
        open_insight_settings()
        restore_consent = True
        wait_for("항상", tap=True)
        expect_consent(True)
        shell("input", "keyevent", "KEYCODE_HOME")
        clock(6500, paused=False)
        key = "|" + APP + "|1|insight:demo-43c296f762ac996a1350cbfd|"
        deadline = time.monotonic() + 45
        while key not in shell("cmd", "notification", "list"):
            if time.monotonic() >= deadline:
                raise RuntimeError("No notification. Check the model fixture and seed --notification.")
            time.sleep(0.5)
        shell("cmd", "statusbar", "expand-notifications")
        wait_for("강물에 빌려준 걱정은 나중에 돌려받아도 괜찮다는 뜻일까요?",
                 tap=True, package="com.android.systemui")
        wait_for("달빛 산책")
        wait_for("좋아요")
        wait_for("뒤로 가기", tap=True)
        wait_for("없음", tap=True)
        expect_consent(False)
        restore_consent = False
    finally:
        try:
            shell("cmd", "statusbar", "collapse")
            if restore_consent:
                # Recover even if Android never posted the notification or opened the wrong screen.
                open_insight_settings()
                wait_for("없음", tap=True)
                expect_consent(False)
        finally:
            if not granted:
                shell("pm", "revoke", APP, permission)
    print("PASS  Background insight, correct story and consent restored", flush=True)


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[3:] not in ([], ["--notification"], ["--opening"], ["--scroll"]):
        raise SystemExit("Usage: python3 tests/android/smoke.py emulator-PORT path/to/app-debug.apk [--notification|--opening|--scroll]")
    serial = sys.argv[1]
    check_install(Path(sys.argv[2]))
    if "tcp:8081 tcp:8081" not in adb("reverse", "--list"):
        raise SystemExit("Forward Metro first: adb -s " + serial + " reverse tcp:8081 tcp:8081")
    granted = has_listener_access()
    with tempfile.TemporaryDirectory() as tmp:
        fixture = Path(tmp).resolve() / "session.apk"
        run("bash", HERE / "build-session.sh", fixture)
        adb("install", "--no-incremental", str(fixture))
        try:
            if not granted:
                set_listener_access(True)
            if "--scroll" in sys.argv[3:]:
                exercise_scroll()
            else:
                exercise()
            if "--opening" in sys.argv[3:]:
                if shell("pm", "list", "packages", OBSERVER):
                    raise SystemExit("Use a clean emulator without the opening observer.")
                observer = Path(tmp).resolve() / "observer.apk"
                run("bash", HERE / "build-session.sh", observer, "--observer")
                adb("install", "--no-incremental", str(observer))
                try:
                    exercise_opening(queued=False)
                    exercise_opening(queued=True)
                finally:
                    adb("uninstall", OBSERVER)
            if "--notification" in sys.argv[3:]:
                exercise_notification()
        finally:
            try:
                shell("am", "force-stop", APP)
                if not granted:
                    set_listener_access(False)
            finally:
                adb("uninstall", FIXTURE)
