import type { ErrorCode } from "@lymo/schemas/error";

import KnownError from "@/shared/errors/KnownError";

interface Problem {
  title: string;
  detail: string;
  searchFirst?: boolean;
}

const retry = { title: "곡을 열지 못했어요", detail: "잠시 후 다시 시도해 주세요." };
const connection = { title: "연결이 지연됐어요", detail: "인터넷 연결을 확인한 뒤 다시 시도해 주세요." };
const login = { title: "앱 인증에 실패했어요", detail: "인터넷 연결을 확인한 뒤 다시 시도해 주세요." };
const missing = { title: "곡을 찾지 못했어요", detail: "제목이나 가수를 입력해 보세요.", searchFirst: true };
const lyrics = { title: "가사를 찾지 못했어요", detail: "같은 곡의 다른 버전을 찾아보세요.", searchFirst: true };

const problems: Record<ErrorCode, Problem> = {
  EXTERNAL_TRACK_NOT_FOUND: { ...missing, detail: "직접 검색해서 지금 듣는 버전을 골라 보세요." },
  EXTERNAL_LYRICS_NOT_FOUND: { title: "시간이 맞는 가사가 없어요", detail: "직접 검색하면 시간 정보가 없는 가사도 읽을 수 있어요.", searchFirst: true },
  TRACK_NOT_FOUND: missing,
  TRACK_LOOKUP_FAILED: { ...retry, title: "곡 정보를 불러오지 못했어요" },
  STORY_NOT_FOUND: { title: "해석을 찾지 못했어요", detail: "곡을 다시 찾아 새 해석을 열어 보세요.", searchFirst: true },
  LYRICS_NOT_FOUND: lyrics,
  LYRICS_TOO_LONG: { title: "가사가 너무 길어요", detail: "짧은 버전으로 다시 찾아보세요.", searchFirst: true },
  AI_GENERATION_FAILED: { title: "해석을 완성하지 못했어요", detail: "다시 시도하면 준비된 부분부터 이어서 만들어요." },
  STORY_SAVE_FAILED: { ...retry, title: "해석을 저장하지 못했어요" },
  TRACK_SAVE_FAILED: { ...retry, title: "곡을 저장하지 못했어요" },
  INVALID_INPUT: { title: "곡 정보를 확인해 주세요", detail: missing.detail, searchFirst: true },
  LYRICS_PROVIDER_NOT_FOUND: lyrics,
  UNAUTHORIZED: login,
};

const local = new Map<string, Problem>([
  ["Lymo에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.", connection],
  ["저장된 설정을 불러오지 못했어요.", { ...retry, title: "설정을 불러오지 못했어요" }],
  ["저장된 곡을 불러오지 못했어요.", { ...retry, title: "저장된 곡을 읽지 못했어요" }],
  ["저장된 해석을 불러오지 못했어요.", { ...retry, title: "저장된 해석을 읽지 못했어요" }],
  ["재생 중인 곡의 가수 정보가 없어요. 제목으로 직접 찾아보세요.",
    { title: "가수 정보가 없어요", detail: "곡 제목으로 직접 찾아보세요.", searchFirst: true }],
  ["재생 중인 곡을 찾을 수 없어요. 음악을 재생하고 다시 시도해주세요.",
    { title: "지금 재생 중인 곡이 없어요", detail: "음악 앱에서 노래를 재생한 뒤 돌아오세요." }],
  ["이 링크에 곡 정보가 없어요. 홈에서 곡을 열어주세요.", missing],
  ["해석 생성 응답이 지연되고 있어요.", { ...retry, title: "해석이 늦어지고 있어요" }],
  ["해석 요청 상태를 확인할 수 없어요.", { ...retry, title: "해석 상태를 확인할 수 없어요" }],
]);

export function playerProblem(error: Error): Problem {
  if (error instanceof KnownError) return problems[error.code] ?? retry;
  if ("code" in error && typeof error.code === "string") {
    const code = error.code.split("/").at(-1);
    if (code === "unauthenticated") return login;
    if (code === "resource-exhausted") return { ...retry, title: "요청이 많아요" };
    if (["unavailable", "deadline-exceeded", "network-request-failed"].includes(code ?? "")) return connection;
  }
  // Never echo arbitrary server, provider or framework exception text.
  return local.get(error.message) ?? retry;
}

export function generationProblem(error?: Error) {
  if (!error) return { message: "나머지 해석을 만들지 못했어요.", searchFirst: false };
  const { title, detail, searchFirst } = playerProblem(error);
  return { message: title + ". " + detail, searchFirst: !!searchFirst };
}
