import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { ERROR_MESSAGES } from "@lymo/schemas/error";
import { useRouter } from "expo-router";
import { Text, TouchableOpacity, View } from "react-native";

import KnownError from "@/shared/errors/KnownError";

import { styles } from "./ErrorIndicator.styles";

interface ErrorIndicatorProps {
  error: Error;
  retry?: () => Promise<void>;
  retrying?: boolean;
}

export default function ErrorIndicator({ error, retry, retrying }: ErrorIndicatorProps) {
  const router = useRouter();

  let message = "알 수 없는 오류가 발생했어요.";

  if (error instanceof KnownError) {
    message = ERROR_MESSAGES[error.code] ?? message;
  } else if ("code" in error && typeof error.code === "string") {
    const code = error.code.split("/").at(-1);
    if (code === "unauthenticated") message = "앱 인증에 실패했어요. 잠시 후 다시 시도해주세요.";
    if (code === "resource-exhausted") message = "요청이 많아요. 잠시 후 다시 시도해주세요.";
    if (code === "unavailable" || code === "deadline-exceeded") {
      message = "연결이 지연됐어요. 잠시 후 다시 시도해주세요.";
    }
  } else if (error.message) {
    message = error.message;
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <MaterialIcons name="error" size={60} style={styles.errorIcon} />
        <Text style={styles.errorMessage}>{message}</Text>
      </View>

      <View style={styles.buttonContainer}>
        <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={() => router.replace("/")}>
          <MaterialIcons name="home" size={20} style={styles.buttonIcon} />
          <Text style={styles.buttonContent}>홈으로</Text>
        </TouchableOpacity>

        {retry && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: retrying, busy: retrying }}
            disabled={retrying}
            style={styles.button}
            onPress={retry}
          >
            <MaterialIcons name="refresh" size={20} style={styles.buttonIcon} />
            <Text style={styles.buttonContent}>{retrying ? "다시 시도 중" : "다시 시도"}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}
