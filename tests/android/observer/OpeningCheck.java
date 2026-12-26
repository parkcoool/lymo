package test.lymo.observer;

import android.app.Activity;
import android.app.Instrumentation;
import android.graphics.Rect;
import android.os.Bundle;
import android.view.accessibility.AccessibilityNodeInfo;

/** Sample without waiting for an idle window. The loading skeleton is animated. */
public final class OpeningCheck extends Instrumentation {
    private static final String PREVIEW = "화자는 걱정을 잠시 내려놓고 자기 발소리에 귀를 기울여요.";

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        start();
    }

    private boolean visible(AccessibilityNodeInfo node, Rect screen) {
        if (node == null) return false;
        if (PREVIEW.equals(String.valueOf(node.getText())) || PREVIEW.equals(String.valueOf(node.getContentDescription()))) {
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
        AccessibilityNodeInfo root = getUiAutomation().getRootInActiveWindow();
        boolean visible = false;
        if (root != null && "com.parkcool.lymoapp".equals(String.valueOf(root.getPackageName()))) {
            Rect screen = new Rect();
            root.getBoundsInScreen(screen);
            visible = visible(root, screen);
        }
        Bundle result = new Bundle();
        result.putBoolean("openingVisible", visible);
        finish(visible ? Activity.RESULT_OK : Activity.RESULT_CANCELED, result);
    }
}
