import { createContext, useContext, useEffect, useRef, useState } from "react";
import { api, write, useTask } from "./api.js";
import { publicSite } from "./publicSite.js";
import { go } from "./routes.js";
import { ErrorLine, Languages, Modal } from "./ui.jsx";

const Site = createContext(null);
export const useSite = () => useContext(Site);
const guest = { member: null, admin: null };

async function readSession() {
  const member = await api("/api/me", { optional: true });
  const admin = member && await api("/api/admin/session", { optional: true });
  return { member, admin: admin && admin.user.id === member?.user.id ? admin : null };
}

export function SiteProvider({ children, showLogin, language, changeLanguage }) {
  const [session, setSession] = useState(guest);
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState(showLogin);
  const [writing, setWriting] = useState(false);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState("");
  const timer = useRef();
  const serial = useRef(0);
  const channel = useRef();
  const task = useTask();
  const { member, admin } = session;

  function notify(text) {
    clearTimeout(timer.current);
    setNotice(text);
    timer.current = setTimeout(() => setNotice(""), 4600);
  }
  function refresh(text, result) {
    setRevision(v => v + 1);
    if (text) notify(result?.publication?.synchronized === false ? "저장했습니다. 공개 반영은 대기 중입니다." : text);
  }
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const current = ++serial.current;
      try {
        const next = await readSession();
        if (alive && current === serial.current) setSession(next);
      } catch (error) {
        if (alive && current === serial.current) { setSession(guest); notify(error.message); }
      } finally {
        if (alive && current === serial.current) setReady(true);
      }
    };
    const sync = () => { setSession(guest); setWriting(false); setAccount(false); setReady(false); load(); };
    const restore = e => { if (e.persisted) sync(); };
    const onNavigate = () => { setWriting(false); setAccount(false); };
    const sessionChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel("mli-site-session") : null;
    channel.current = sessionChannel;
    if (sessionChannel) sessionChannel.onmessage = sync;
    window.addEventListener("mli-session-expired", sync);
    window.addEventListener("pageshow", restore);
    window.addEventListener("hashchange", onNavigate);
    window.addEventListener("popstate", onNavigate);
    load();
    return () => {
      alive = false;
      sessionChannel?.close();
      window.removeEventListener("mli-session-expired", sync);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("hashchange", onNavigate);
      window.removeEventListener("popstate", onNavigate);
      clearTimeout(timer.current);
    };
  }, []);

  function login(event) {
    event.preventDefault();
    if (publicSite) return;
    const fields = event.currentTarget.elements;
    const username = fields.namedItem("username").value;
    const password = fields.namedItem("password").value;
    fields.namedItem("password").value = "";
    task.run(async () => {
      const { nonce, csrfToken } = await api("/api/auth/challenge", { method: "POST" });
      const signedIn = await api("/api/auth/local", {
        method: "POST", body: { username, password, nonce, csrfToken },
      });
      ++serial.current;
      const next = await readSession();
      if (next.member?.user.id !== signedIn.user.id) {
        throw new Error("로그인 상태를 확인할 수 없어요. 다시 시도해 주세요.");
      }
      setSession(next);
      setAccount(false);
      setWriting(account === "write");
      channel.current?.postMessage("updated");
      refresh("로그인했습니다.");
    });
  }
  function logout() {
    task.run(async () => {
      await write(member, "/api/auth/logout");
      ++serial.current;
      setSession(guest);
      setAccount(false);
      setWriting(false);
      channel.current?.postMessage("updated");
      refresh("로그아웃했습니다.");
    });
  }
  function verifyAdmin(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const code = form.elements.namedItem("code").value;
    form.reset();
    task.run(async () => {
      await write(member, "/api/admin/session", { code });
      const next = await readSession();
      if (!next.admin) throw new Error("관리 권한을 확인하지 못했습니다.");
      setSession(next);
      channel.current?.postMessage("updated");
      refresh("운영자로 인증했습니다.");
      if (location.pathname.endsWith("/admin-entry")) go("admin/dashboard");
    });
  }
  function updateProfile(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    task.run(async () => {
      const { user } = await write(member, "/api/me", data, "PATCH");
      setSession(old => ({ ...old, member: { ...member, user } }));
      channel.current?.postMessage("updated");
      changeLanguage(user.preferredLanguage);
      setAccount(false);
      refresh("프로필을 저장했습니다.");
    });
  }
  function openAccount(intent) { task.clear(); setAccount(intent === "write" ? "write" : true); }
  function closeAccount() { task.clear(); setAccount(false); }
  const can = permission => Boolean(admin?.permissions?.includes(permission));
  const value = { member, admin, can, ready, revision, refresh, notify, language, changeLanguage,
    openAccount, login, logout, accountOpen: Boolean(account), verifyAdmin, writing, setWriting, authBusy: task.busy || !ready, authError: account ? "" : task.error };

  return <Site.Provider value={value}>
    {children}
    {notice && <div className="site-notice" role="status">{notice}</div>}
    {account && <Modal title={member ? "내 계정" : "로그인"} close={closeAccount} busy={task.busy}>
      {!ready ? <p>로그인 상태를 확인하고 있어요.</p> : <>
        {member && <form className="fields" key={member.user.id} onSubmit={updateProfile}>
          <label>닉네임<input name="nickname" required maxLength="40" defaultValue={member.user.nickname} /></label>
          <label>선호 언어<select name="preferredLanguage" defaultValue={member.user.preferredLanguage}><Languages /></select></label>
          <div className="actions"><button disabled={task.busy} className="solid">프로필 저장</button>
            <a href="#mine" onClick={closeAccount}>내 활동</a>
            <button type="button" disabled={task.busy} onClick={logout}>로그아웃</button></div>
        </form>}
        {!member && <LoginForm focusUsername />}
      </>}
      <ErrorLine error={task.error} />
    </Modal>}
  </Site.Provider>;
}

function LoginForm({ focusUsername = false }) {
  const { login, authBusy } = useSite();
  if (publicSite) return <p role="status">현재 로그인을 이용할 수 없습니다. 소개와 이론 자료, FAQ는 로그인 없이 보실 수 있어요.</p>;
  return <form className="fields sign-in" method="post" onSubmit={login} aria-busy={authBusy}>
    <label>아이디
      <input name="username" type="text" required maxLength={64} autoComplete="username" autoFocus={focusUsername}
        autoCapitalize="none" spellCheck={false} disabled={authBusy} />
    </label>
    <label>비밀번호
      <input name="password" type="password" required maxLength={128}
        autoComplete="current-password" disabled={authBusy} />
    </label>
    <button type="submit" className="solid" disabled={authBusy}>{authBusy ? "로그인 중…" : "로그인"}</button>
  </form>;
}

export function Gate({ adminOnly = false }) {
  const { ready, member, authBusy, authError, accountOpen, logout, verifyAdmin } = useSite();
  if (!ready) return <p role="status">계정 확인 중…</p>;
  return <section className="panel gate">
    <h2>{adminOnly ? "관리자 인증" : "회원 로그인"}</h2>
    {!member && <>
      <p className="quiet">{adminOnly ? "운영자 계정으로 로그인한 후 관리자 코드를 입력해 주세요."
        : "로그인하면 내 글과 댓글을 확인할 수 있어요."}</p>
      {!accountOpen && <LoginForm />}
    </>}
    {member && adminOnly && <>
      <div className="actions"><span>현재 계정 · {member.user.nickname}</span>
        <button type="button" disabled={authBusy} onClick={logout}>로그아웃</button></div>
      <p className="quiet">일반 회원으로 로그인했다면 로그아웃 후 운영자 계정으로 다시 로그인해 주세요.</p>
      <form onSubmit={verifyAdmin} className="fields" method="post" autoComplete="off">
        <label>관리자 코드<input name="code" type="password" required maxLength={128} autoComplete="off" /></label>
        <button className="solid" disabled={authBusy}>인증하고 입장</button>
      </form>
    </>}
    <ErrorLine error={authError} />
  </section>;
}
