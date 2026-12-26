import { ERROR_MESSAGES } from "@lymo/schemas/error";

import KnownError from "@/shared/errors/KnownError";

export function playerError(error: Error) {
  if (error instanceof KnownError) {
    if (error.code === "EXTERNAL_TRACK_NOT_FOUND") return "재생 중인 곡을 정확히 찾지 못했어요.";
    if (error.code === "EXTERNAL_LYRICS_NOT_FOUND") return "이 곡과 시간이 맞는 가사를 찾지 못했어요.";
    if (error.code === "AI_GENERATION_FAILED") return "가사를 불러왔지만 해석을 완성하지 못했어요.";
    return ERROR_MESSAGES[error.code] ?? "곡을 열지 못했어요.";
  }
  if ("code" in error && typeof error.code === "string") {
    const code = error.code.split("/").at(-1);
    if (code === "unauthenticated") return "앱 인증에 실패했어요. 잠시 후 다시 시도해 주세요.";
    if (code === "resource-exhausted") return "요청이 많아요. 잠시 후 다시 시도해 주세요.";
    if (["unavailable", "deadline-exceeded", "network-request-failed"].includes(code ?? "")) {
      return "연결이 지연됐어요. 인터넷 연결을 확인해 주세요.";
    }
  }
  // Only show locally authored messages. Provider and server errors can
  // include request details, paths and identifiers.
  if (/^(?:Lymo에 연결하지 못했어요|저장된 설정을|재생 중인 곡을 찾을|재생 중인 곡의 가수 정보가 없어요|이 링크에 곡|해석 생성 응답이|해석 요청 상태를)/u.test(error.message)) {
    return error.message;
  }
  return "곡을 열지 못했어요. 잠시 후 다시 시도해 주세요.";
}
