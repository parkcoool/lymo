"""Read the built-in example and a long, untimed demo track. Never uses a phone."""
from pathlib import Path
import re
import sys
import time

import smoke

LINE = "I lend the river my last worry"
TARGET = "Window 117 holds the afternoon rain"


def tap(label, *, prefix=False, selected=False, allow_many=False):
    limit = time.monotonic() + 20
    while time.monotonic() < limit:
        items = []
        for node in smoke.nodes():
            names = [node.get("text", ""), node.get("content-desc", "")]
            if not any((s.startswith(label) if prefix else s == label) for s in names):
                continue
            if node.get("enabled") == "true" and (not selected or node.get("selected") == "true"):
                items.append(node)
        if not items:
            continue
        choices = [n for n in items if n.get("clickable") == "true"] or items
        if len(choices) != 1 and not allow_many:
            raise RuntimeError("More than one target for " + label)
        left, top, right, bottom = map(int, re.findall(r"\d+", choices[0].get("bounds")))
        smoke.shell("input", "tap", str((left + right) // 2), str((top + bottom) // 2))
        time.sleep(0.3)
        return
    raise RuntimeError("Missing control: " + label)


def press_back():
    smoke.shell("input", "keyevent", "4")
    time.sleep(0.4)


def visible_height(node):
    # UIAutomator can return an attached, clipped cell with inverted bounds.
    _, top, _, bottom = map(int, re.findall(r"-?\d+", node.get("bounds")))
    return bottom - top


def target_height():
    line = next(n for n in smoke.nodes() if n.get("text") == TARGET)
    return visible_height(line)


def navigation_top():
    info = smoke.shell("dumpsys", "window", "displays")
    frame = re.search(r"DisplayFrames w=(\d+) h=(\d+)", info)
    if not frame:
        raise RuntimeError("Missing current display size")
    _, height = map(int, frame.groups())
    bar = re.search(r"(?:ITYPE_NAVIGATION_BAR|navigationBars) [^\n]*?(?:frame|mFrame)=\[0,(\d+)\]\[\d+,\d+\].*?visible=true",
                    info, re.I)
    return int(bar.group(1)) if bar and int(bar.group(1)) > 0 else height


def example():
    smoke.start()
    tap("재생 중인 음악 연결하기")
    tap("나중에")
    tap("해석 미리 보기")
    tap("예시 일시정지")
    smoke.wait_for("예시 이어 보기")
    print("PASS  Declined media access and opened the silent example", flush=True)
    tap("읽기 설정")
    tap("학습")
    press_back()
    tap("번역 확인", allow_many=True)
    smoke.wait_for("번역 가리기")
    tap("읽기 설정")
    tap("감상")
    press_back()
    smoke.wait_for("마지막 걱정을 강물에 빌려줘")
    tap("읽기 설정")
    tap("해석")
    press_back()
    smoke.wait_for("나중에 돌려받을 생각으로 잠시 빌려주다")
    print("PASS  Learn, reveal, listen and interpretation", flush=True)
    tap("가사에서 찾기")
    tap("2, " + LINE, prefix=True)
    tap(LINE, selected=True)
    tap("가사 저장")
    tap("lend 표현 저장")
    smoke.wait_for("lend 표현 저장 취소")
    press_back()
    smoke.start()
    tap("보관함")
    tap("가사")
    smoke.wait_for(LINE + " 저장 취소")
    tap("가사 전체 삭제")
    tap("취소")
    smoke.wait_for(LINE + " 저장 취소")
    tap("표현")
    smoke.wait_for("lend 저장 취소")
    tap("카드로 복습")
    smoke.wait_for("표현 복습")
    meaning = "나중에 돌려받을 생각으로 잠시 빌려주다"
    if any(n.get("text") == meaning for n in smoke.nodes()):
        raise RuntimeError("Expression answer is visible before reveal")
    tap("뜻 보기")
    smoke.wait_for(meaning)
    smoke.shell("input", "keyevent", "KEYCODE_HOME")
    time.sleep(0.7)
    smoke.shell("am", "start", "-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER",
                "-n", "com.parkcool.lymoapp/.MainActivity")
    smoke.wait_for(meaning)
    tap("한 번 더")
    tap("1장 다시 보기")
    tap("뜻 보기")
    tap("기억나요")
    smoke.wait_for("모두 기억했어요")
    tap("마치기")
    smoke.wait_for("lend 저장 취소")
    print("PASS  Recall a saved expression, repeat a missed card and keep the original", flush=True)
    tap("2번째 줄, lend", prefix=True)
    smoke.wait_for(LINE, selected=True)
    print("PASS  Saved line and expression, restarted, canceled deletion and returned to line 2", flush=True)


def check_header():
    smoke.wait_for("읽기 전용")
    screen = smoke.nodes()
    def bounds(name):
        item = next(n for n in screen if n.get("resource-id", "").endswith(name))
        return tuple(map(int, re.findall(r"\d+", item.get("bounds"))))
    toolbar = next(n for n in screen if n.get("content-desc") == "읽기 설정")
    edge = int(re.findall(r"\d+", toolbar.get("bounds"))[3])
    left, top, right, bottom = bounds("reader-album-cover")
    _, title_top, _, title_bottom = bounds("reader-track-title")
    if top <= edge or abs((right - left) - (bottom - top)) > 2 or title_top <= edge or title_bottom <= title_top:
        raise RuntimeError("Cover or title is obscured on first open")
    print("PASS  Full album cover and title start below the toolbar", flush=True)


def scroll_to(label):
    width, height = map(int, smoke.shell("wm", "size").split()[-1].split("x"))
    for _ in range(12):
        if any(label in (n.get("text"), n.get("content-desc")) for n in smoke.nodes()):
            return
        smoke.shell("input", "swipe", str(width // 2), str(height * 4 // 5), str(width // 2), str(height // 3), "340")
        time.sleep(0.4)
    raise RuntimeError("Could not scroll to " + label)


def long_track():
    smoke.start()
    tap("검색")
    tap("Lymo에 등록된 곡만")
    if not any(n.get("checked") == "true" and n.get("content-desc") == "Lymo에 등록된 곡만"
               for n in smoke.nodes()):
        raise RuntimeError("Local catalog filter is not checked")
    tap("곡 제목 또는 가수")
    smoke.shell("input", "text", "Rain")
    smoke.shell("input", "keyevent", "66")
    tap("Rain Archive, Window Seat", prefix=True)
    smoke.wait_for("시간 정보가 없어요. 원하는 줄로 직접 이동할 수 있어요.")
    check_header()
    tap("표지에서 곡 정보 보기")
    smoke.wait_for("곡 정보")
    smoke.wait_for("Rain Archive")
    press_back()
    smoke.wait_for("읽기 전용")
    tap("가사에서 찾기")
    tap("가사 검색")
    smoke.shell("input", "text", "117")
    tap("117, " + TARGET, prefix=True)
    smoke.wait_for(TARGET, selected=True)
    print("PASS  Catalog search and jump to line 117 in a 128-line untimed track", flush=True)
    tap("곡 정보 보기, Rain Archive")
    smoke.wait_for("곡 정보")
    scroll_to("비 오는 날의 창문마다 다른 오후를 떠올려요.")
    scroll_to("곡 이야기 신고")
    tap("곡 이야기 신고")
    smoke.wait_for("AI 해석 신고")
    press_back()
    smoke.wait_for("곡 정보")
    press_back()
    smoke.wait_for(TARGET, selected=True)
    print("PASS  Inspect album notes and back out of the report without leaving line 117", flush=True)
    original = target_height()
    for size in ("더 크게", "기본"):
        tap("읽기 설정")
        tap(size)
        press_back()
        smoke.wait_for(TARGET, selected=True)
        height = target_height()
        if size == "더 크게" and height <= original:
            raise RuntimeError("Chosen line did not enlarge")
        if size == "기본" and abs(height - original) > 1:
            raise RuntimeError("Original size did not return")
    smoke.start()
    tap("이어서 보기, Rain Archive")
    smoke.wait_for(TARGET, selected=True)
    print("PASS  Long track resize, idle layout and restored reader anchor", flush=True)
    tap("가사에서 찾기")
    tap("가사 검색")
    smoke.shell("input", "text", "121")
    tap("121, Window 121", prefix=True)
    first = "Window 121 holds the afternoon rain and all the colors we left on the bus"
    smoke.wait_for(first, selected=True)
    for _ in range(2):
        tap("읽기 설정")
        tap("문단 이해하기")
        press_back()
        smoke.wait_for(first, selected=True)
    print("PASS  First line after a taller-than-screen note survives hiding and showing annotations", flush=True)
    # Drag a little towards the preceding note. This explicitly drops the
    # search highlight so the list must keep the reader's own scroll position.
    width, height = map(int, smoke.shell("wm", "size").split()[-1].split("x"))
    smoke.shell("input", "swipe", str(width // 2), str(height // 3), str(width // 2), str(46 * height // 100), "850")
    time.sleep(0.6)
    screen = smoke.nodes()
    if not any("한 줄 위의 해설이" in n.get("text", "") and visible_height(n) > 0 for n in screen):
        raise RuntimeError("Expected the long annotation at the top after dragging")
    if not any(n.get("text") == first and n.get("selected") != "true" and visible_height(n) > 0 for n in screen):
        raise RuntimeError("The finger drag did not drop the selected line")
    # The second cycle starts with the note clipped just above the viewport.
    # Removing it used to leave an empty screen until the next gesture.
    for _ in range(4):
        tap("읽기 설정")
        tap("문단 이해하기")
        press_back()
        smoke.wait_for(first)
        if not any(n.get("text") == first and visible_height(n) > 0 for n in smoke.nodes()):
            raise RuntimeError("The target line was measured outside the viewport")
    print("PASS  Manual scroll position stays readable across annotation changes without a search highlight", flush=True)
    tap("가사에서 찾기")
    tap("가사 검색")
    smoke.shell("input", "text", "128")
    tap("128, Window 128", prefix=True)
    smoke.wait_for("Window 128 holds the afternoon rain", selected=True)
    last = next(n for n in smoke.nodes() if n.get("text") == "128번째 유리창에 오후의 비가 맺혀")
    height = navigation_top()
    if int(re.findall(r"\d+", last.get("bounds"))[-1]) > height:
        raise RuntimeError("Last translation is too close to the system bar")
    print("PASS  Last translation above bottom overlay", flush=True)
    tap("Window 128 holds the afternoon rain", selected=True)
    scroll_to("이 줄의 해석 신고")
    tap("이 줄의 해석 신고")
    smoke.wait_for("128번째 줄  ·  한국어 해석")
    scroll_to("번역이 틀리거나 어색해요")
    tap("번역이 틀리거나 어색해요")
    tap("신고 보내기")
    smoke.wait_for("신고를 접수했어요")
    tap("확인")
    smoke.expect_count("lastLineReports", 1)
    smoke.wait_for("Window 128 holds the afternoon rain", selected=True)
    print("PASS  Report the translation on line 128 and return to the same line", flush=True)


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[3:] not in ([], ["--long"]):
        raise SystemExit("Usage: python3 tests/android/reader.py emulator-PORT path/to/app-debug.apk [--long]")
    smoke.serial = sys.argv[1]
    smoke.check_install(Path(sys.argv[2]))
    if "tcp:8081 tcp:8081" not in smoke.adb("reverse", "--list"):
        raise SystemExit("Forward Metro first.")
    if smoke.has_listener_access():
        raise SystemExit("Start without notification listener access on a fresh demo installation.")
    if "--long" not in sys.argv[3:]:
        example()
    long_track()
    if smoke.has_listener_access():
        raise RuntimeError("Unexpected change in listener access")
