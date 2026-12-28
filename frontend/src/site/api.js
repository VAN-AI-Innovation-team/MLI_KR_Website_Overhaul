import { useCallback, useEffect, useRef, useState } from "react";
import { publicRead, publicSite } from "./publicSite.js";

const errors = {
  INVALID_LOGIN: "아이디 또는 비밀번호를 확인해 주세요.",
  LOGIN_RATE_LIMITED: "로그인 요청이 많습니다. 잠시 후 다시 시도해 주세요.",
  LOGIN_CHALLENGE_INVALID: "로그인 요청이 만료됐어요. 다시 시도해 주세요.",
  ADMIN_AUTH_FAILED: "허용된 운영자 계정과 코드를 확인해 주세요.",
  INVALID_SCHEDULE: "예약 발행 시각은 지금보다 이후로 선택해 주세요.",
  COMMUNITY_PAUSED: "회원 글·댓글 작성을 일시 중단했습니다. 기존 게시물은 계속 읽을 수 있어요.",
  GOOGLE_REAUTH_REQUIRED: "운영자 계정으로 다시 로그인해 주세요.",
  INVALID_PERIOD: "시작일과 종료일을 모두 선택해 주세요. 한 번에 최대 366일까지 조회할 수 있어요.",
  CONSENT_REQUIRED: "닉네임과 필수 동의를 확인해 주세요.",
  VERSION_CONFLICT: "다른 변경 사항이 있어요. 새로고침한 후 다시 시도해 주세요.",
  TOO_MANY_ATTEMPTS: "요청이 많습니다. 잠시 후 다시 시도해 주세요.",
  POST_NOT_FOUND: "삭제되었거나 아직 공개되지 않은 글입니다.",
  COMMENTS_CLOSED: "이 글에는 댓글을 남길 수 없습니다.",
  APPROVAL_REQUIRED: "먼저 원문을 승인해 주세요.",
  REPORT_ALREADY_EXISTS: "이미 접수한 신고입니다.",
  INVALID_STATUS_TRANSITION: "현재 상태에서 선택할 수 없는 단계입니다.",
  CONFIRMED_TIME_REQUIRED: "일정을 확정하려면 미래의 날짜와 시간을 선택해 주세요.",
  FOLLOW_UP_IN_PAST: "후속 확인 시간은 현재보다 이후로 선택해 주세요.",
  INVALID_INPUT: "입력한 내용과 길이를 확인해 주세요.",
  NICKNAME_INVALID: "닉네임의 길이와 문자를 확인해 주세요.",
  TRANSLATION_EXISTS: "이 언어로 작성한 번역이 이미 있습니다.",
  TRANSLATION_OUTDATED: "원문이 변경됐어요. 번역 초안을 다시 저장해 주세요.",
  APPROVED_ORIGINAL_REQUIRED: "승인된 원본을 선택해 주세요.",
  RIGHTS_CONFIRMATION_REQUIRED: "자료의 사용 권한을 먼저 확인해 주세요.",
  PUBLIC_PAGE_NOT_VERIFIED: "홈페이지에서 제공하는 공개 경로를 입력해 주세요.",
  ROUTE_PATH_EXISTS: "다른 메뉴에서 사용하는 경로입니다.",
};

export async function api(path, { method = "GET", body, csrf, key, signal, optional = false } = {}) {
  if (publicSite) return publicRead(path, method, optional);
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (csrf) headers["X-CSRF-Token"] = csrf;
  if (key) headers["Idempotency-Key"] = key;
  let response, result;
  try {
    response = await fetch(path, { method, headers, credentials: "same-origin", cache: "no-store",
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(18000)]) : AbortSignal.timeout(18000),
      body: JSON.stringify(body) });
    result = await response.json();
  } catch {
    throw new Error("서버 응답을 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.");
  }
  if (response.ok) return result;
  if (optional && [401, 403].includes(response.status)) return null;
  if (response.status === 401 && path !== "/api/auth/local") window.dispatchEvent(new Event("mli-session-expired"));
  if (result.error === "LOGIN_RATE_LIMITED") {
    const seconds = Number(response.headers.get("Retry-After"));
    if (seconds > 0) throw new Error(`로그인이 잠시 제한됐어요. ${seconds}초 후에 다시 시도해 주세요.`);
  }
  const fallback = response.status === 401 ? "다시 로그인해 주세요."
    : response.status === 403 ? "이 작업에 필요한 권한이 없습니다."
    : response.status === 429 ? errors.TOO_MANY_ATTEMPTS : "처리하지 못했습니다. 입력 내용을 확인해 주세요.";
  throw new Error(errors[result.error] ?? fallback);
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
    api(path, { signal: controller.signal, ...(search && { method: "POST", body: { q: search }, csrf }) }).then(data => update({ data }), error => update({ error: error.message }));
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
