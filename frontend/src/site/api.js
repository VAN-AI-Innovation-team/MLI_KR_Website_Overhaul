import { useCallback, useEffect, useRef, useState } from "react";
import { publicRead, publicSite } from "./publicSite.js";
import { currentText, fill } from "../i18n/index.js";

// Messages that only operators can see. Visitor-facing errors are in src/i18n/messages.
const adminErrors = {
  DISPOSAL_CONFLICT: "보관 기한, 접수번호 또는 변경 이력을 확인하고 다시 불러와 주세요.",
  ADMIN_AUTH_FAILED: "허용된 운영자 계정과 코드를 확인해 주세요.",
  INVALID_SCHEDULE: "예약 발행 시각은 지금보다 이후로 선택해 주세요.",
  GOOGLE_REAUTH_REQUIRED: "운영자 계정으로 다시 로그인해 주세요.",
  INVALID_PERIOD: "시작일과 종료일을 모두 선택해 주세요. 한 번에 최대 366일까지 조회할 수 있어요.",
  CONSENT_REQUIRED: "닉네임과 필수 동의를 확인해 주세요.",
  APPROVAL_REQUIRED: "먼저 원문을 승인해 주세요.",
  INVALID_STATUS_TRANSITION: "현재 상태에서 선택할 수 없는 단계입니다.",
  CONFIRMED_TIME_REQUIRED: "일정을 확정하려면 미래의 날짜와 시간을 선택해 주세요.",
  FOLLOW_UP_IN_PAST: "후속 확인 시간은 현재보다 이후로 선택해 주세요.",
  TRANSLATION_EXISTS: "이 언어로 작성한 번역이 이미 있습니다.",
  TRANSLATION_OUTDATED: "원문이 변경됐어요. 번역 초안을 다시 저장해 주세요.",
  APPROVED_ORIGINAL_REQUIRED: "승인된 원본을 선택해 주세요.",
  RIGHTS_CONFIRMATION_REQUIRED: "자료의 사용 권한을 먼저 확인해 주세요.",
  PUBLIC_PAGE_NOT_VERIFIED: "홈페이지에서 제공하는 공개 경로를 입력해 주세요.",
  ROUTE_PATH_EXISTS: "다른 메뉴에서 사용하는 경로입니다.",
};

export async function api(path, { method = "GET", body, csrf, key, signal, optional = false } = {}) {
  if (publicSite && /^\/api\/(knowledge|posts)([/?]|$)/.test(path)) return publicRead(path, method);
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (csrf) headers["X-CSRF-Token"] = csrf;
  if (key) headers["Idempotency-Key"] = key;
  const { errors } = currentText();
  let response, result;
  try {
    response = await fetch(path, { method, headers, credentials: "same-origin", cache: "no-store",
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(18000)]) : AbortSignal.timeout(18000),
      body: JSON.stringify(body) });
    result = await response.json();
  } catch {
    throw new Error(errors.network);
  }
  if (response.ok) return result;
  if (optional && ([401, 403].includes(response.status) || (publicSite && response.status === 503))) return null;
  if (response.status === 401 && !["/api/auth/local", "/api/auth/login", "/api/auth/register"].includes(path)) window.dispatchEvent(new Event("mli-session-expired"));
  if (result.error === "LOGIN_RATE_LIMITED") {
    const seconds = Number(response.headers.get("Retry-After"));
    if (seconds > 0) throw new Error(fill(errors.lockedFor, { n: seconds }));
  }
  const fallback = response.status === 401 ? errors.unauthorized
    : response.status === 403 ? errors.forbidden
    : response.status === 429 ? errors.TOO_MANY_ATTEMPTS : errors.failed;
  throw new Error(errors[result.error] ?? adminErrors[result.error] ?? fallback, { cause: result.error });
}

export const write = (session, path, body, method = "POST", key) =>
  api(path, { method, body, csrf: session.csrfToken, key });

// Abort superseded reads and never render a detail belonging to an old selection.
export function useData(path, revision = 0, search = "", csrf = null) {
  const [state, setState] = useState({});
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick(value => value + 1), []);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const update = next => { if (!controller.signal.aborted) setState({ path, search, ...next }); };
    api(path, { signal: controller.signal, ...(search && { method: "POST", body: { q: search }, csrf }) })
      .then(data => update({ data }), error => update({ error: error.message, errorCode: error.cause }));
    return () => controller.abort();
  }, [path, tick, revision, search, csrf]);
  return { ...(path && state.path === path && state.search === search ? state : {}), reload };
}

export function useTask() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(action) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); lock.current = false; }
  }
  return { run, busy, error, clear: () => setError("") };
}
