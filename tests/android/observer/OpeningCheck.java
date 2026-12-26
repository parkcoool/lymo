package test.lymo.observer;

import android.app.Activity;
import android.app.Instrumentation;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityNodeInfo;

/** Sample without waiting for an idle window. The loading skeleton is animated. */
public final class OpeningCheck extends Instrumentation {
    private static final String PREVIEW = "화자는 걱정을 잠시 내려놓고 자기 발소리에 귀를 기울여요.";

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        start();
    }

    private int visited;
    private int matched;

    private boolean visible(AccessibilityNodeInfo node, Rect screen) {
        if (node == null) return false;
        visited++;
        if (PREVIEW.equals(String.valueOf(node.getText())) || PREVIEW.equals(String.valueOf(node.getContentDescription()))) {
            matched++;
            Rect bounds = new Rect();
            node.getBoundsInScreen(bounds);
            return node.isVisibleToUser() && !bounds.isEmpty() && screen.contains(bounds)
                    && bounds.top > screen.top + screen.height() / 10;
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            if (visible(node.getChild(i), screen)) return true;
        }
        return false;
    }

    @Override public void onStart() {
        int frames = 0;
        int samples = 0;
        int windows = 0;
        long end = SystemClock.elapsedRealtime() + 2500;
        do {
            SystemClock.sleep(180);
            AccessibilityNodeInfo root = getUiAutomation().getRootInActiveWindow();
            samples++;
            if (root == null || !"com.parkcool.lymoapp".equals(String.valueOf(root.getPackageName()))) continue;
            windows++;
            Rect screen = new Rect();
            root.getBoundsInScreen(screen);
            if (visible(root, screen)) frames++;
        } while (frames < 2 && SystemClock.elapsedRealtime() < end);
        Bundle result = new Bundle();
        result.putInt("samples", samples);
        result.putInt("windows", windows);
        result.putInt("visited", visited);
        result.putInt("matched", matched);
        result.putBoolean("openingVisible", frames == 2);
        finish(frames == 2 ? Activity.RESULT_OK : Activity.RESULT_CANCELED, result);
    }
}
