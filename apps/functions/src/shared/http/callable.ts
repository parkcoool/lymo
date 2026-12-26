import { createHash } from "node:crypto";

import admin from "firebase-admin";
import { CallableRequest, HttpsError } from "firebase-functions/https";

import { isDemoFunctionsEmulator } from "@/config/firebaseRuntime";

import { isBoundedCallableData } from "./inputLimits";

export const enforceAppCheck = !isDemoFunctionsEmulator;
const MAX_CALLABLE_BODY_BYTES = 8_192;

export function documentKey(...parts: (string | number)[]) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

interface InputSchema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

export function authenticatedInput<T>(request: CallableRequest<unknown>, schema: InputSchema<T>) {
  if (!request.auth) throw new HttpsError("unauthenticated", "로그인이 필요합니다.");

  if (
    (request.rawRequest.rawBody?.length ?? 0) > MAX_CALLABLE_BODY_BYTES ||
    !isBoundedCallableData(request.data)
  ) {
    throw new HttpsError("invalid-argument", "입력값을 확인해 주세요.");
  }

  const result = schema.safeParse(request.data);
  if (!result.success) throw new HttpsError("invalid-argument", "입력값을 확인해 주세요.");
  return { uid: request.auth.uid, input: result.data };
}

export async function takeQuota(
  operation: string,
  uid: string,
  limit: number,
  windowMs: number,
  globalLimit?: number
) {
  const db = admin.firestore();
  const now = Date.now();
  const window = Math.floor(now / windowMs);
  const expiresAt = new Date((window + 2) * windowMs);
  const quotas = db.collection("callableQuotas");
  const ref = quotas.doc(documentKey(operation, uid));
  const global = globalLimit === undefined ? null : quotas.doc(documentKey(operation));

  await db.runTransaction(async (tx) => {
    const [userSnapshot, globalSnapshot] = global ? await tx.getAll(ref, global) : [await tx.get(ref)];
    const usage = userSnapshot.data();
    const globalUsage = globalSnapshot?.data();
    const count: number = usage?.window === window ? usage.count : 0;
    const globalCount: number = globalUsage?.window === window ? globalUsage.count : 0;

    if (count >= limit || (globalLimit !== undefined && globalCount >= globalLimit)) {
      throw new HttpsError("resource-exhausted", "잠시 뒤 다시 시도해 주세요.");
    }

    tx.set(ref, { window, count: count + 1, expiresAt });
    if (global) tx.set(global, { window, count: globalCount + 1, expiresAt });
  });
}
