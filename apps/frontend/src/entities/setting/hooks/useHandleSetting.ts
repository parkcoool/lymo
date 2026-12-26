import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import MediaInsightServiceModule from "modules/media-insight-service";

import { showMessage, showPrompt } from "@/shared/components/Prompt";

import type { Setting } from "../models/types";
import convertSettingToJSON from "../utils/convertSettingToJSON";
import { readStoredSetting } from "../utils/parseSettingJSON";

const INITIAL_SETTING = readStoredSetting(null);
const SAVE_DELAY_MS = 350;

function applyInsightSetting(setting: Setting) {
  const { notificationFrequency, insightConsent, language } = setting;
  if (notificationFrequency === undefined) return true;

  try {
    const enabled = insightConsent === true && notificationFrequency !== "never";
    MediaInsightServiceModule.applySettings(enabled, notificationFrequency, language);
    return true;
  } catch {
    showMessage("인사이트 알림 설정을 적용하지 못했어요.");
    return false;
  }
}

export default function useHandleSetting() {
  const [setting, setSetting] = useState(INITIAL_SETTING);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const latest = useRef(setting);
  const dirty = useRef(false);
  const pendingSave = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const writes = useRef(Promise.resolve());

  const retryLoad = () => {
    setLoadError(false);
    setLoadAttempt((attempt) => attempt + 1);
  };

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const saved = await AsyncStorage.getItem("setting");
        const parsed = readStoredSetting(saved);
        if (!active) return;

        latest.current = {
          ...parsed,
          notificationFrequency: MediaInsightServiceModule.getNotificationFrequency() ?? undefined,
          insightConsent: MediaInsightServiceModule.getInsightConsent(),
        };
        applyInsightSetting(latest.current);
        setSetting(latest.current);
        setReady(true);
      } catch {
        if (active) setLoadError(true);
      }
    }
    void restore();
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  const flush = useCallback(function flushSettings() {
    clearTimeout(pendingSave.current);
    if (!dirty.current) return;

    dirty.current = false;
    const serialized = JSON.stringify(convertSettingToJSON(latest.current));
    writes.current = writes.current
      .then(() => AsyncStorage.setItem("setting", serialized))
      .catch(() => {
        if (JSON.stringify(convertSettingToJSON(latest.current)) !== serialized) return;
        dirty.current = true;
        showPrompt({
          title: "설정을 저장하지 못했어요", message: "변경한 설정을 기기에 다시 저장할 수 있어요.",
          confirm: "다시 시도", cancel: "닫기", onConfirm: flushSettings,
        });
      });
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") flush();
    });
    return () => {
      subscription.remove();
      flush();
    };
  }, [flush]);

  const handleUpdateSetting = useCallback(
    (update: Setting | ((previous: Setting) => Setting)) => {
      if (!ready) return;
      const previous = latest.current;
      const next = typeof update === "function" ? update(previous) : update;
      if (Object.is(previous, next)) return;

      const insightChanged =
        next.insightConsent !== previous.insightConsent ||
        next.notificationFrequency !== previous.notificationFrequency ||
        next.language !== previous.language;
      if (insightChanged && !applyInsightSetting(next)) return;

      latest.current = next;
      setSetting(next);
      if (
        next.language === previous.language &&
        next.sync === previous.sync &&
        next.readingMode === previous.readingMode &&
        next.textSize === previous.textSize &&
        next.showOriginal === previous.showOriginal &&
        next.showTranslation === previous.showTranslation &&
        next.autoFollow === previous.autoFollow &&
        next.showSectionNotes === previous.showSectionNotes
      ) return;

      dirty.current = true;
      if (next.language !== previous.language) {
        flush();
      } else {
        clearTimeout(pendingSave.current);
        pendingSave.current = setTimeout(flush, SAVE_DELAY_MS);
      }
    },
    [flush, ready]
  );

  return { setting, handleUpdateSetting, ready, loadError, retryLoad };
}
