import { createContext, useContext, useEffect, useRef, useState } from "react";
import { api, write, useTask, useData } from "./api.js";
import { publicSite, verificationText } from "./publicSite.js";
import { go } from "./routes.js";
import { useText } from "../i18n/index.js";
import { ErrorLine, Languages, Modal } from "./ui.jsx";

const Site = createContext(null);
export const useSite = () => useContext(Site);
const guest = { member: null, admin: null };

async function readSession() {
  const member = await api("/api/me?optional=1", { optional: true });
  const admin = member && await api("/api/admin/session?optional=1", { optional: true });
  return { member, admin: admin && admin.user.id === member?.user.id ? admin : null };
}

export function SiteProvider({ children, showLogin, language, changeLanguage }) {
  const [session, setSession] = useState(guest);
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState(showLogin);
  const [register, setRegister] = useState(false);
  const [writing, setWriting] = useState(false);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState("");
  const timer = useRef();
  const serial = useRef(0);
  const channel = useRef();
  const task = useTask();
  const { member, admin } = session;
  const { account: text, nav } = useText();

  function notify(text) {
    clearTimeout(timer.current);
    setNotice(text);
    timer.current = setTimeout(() => setNotice(""), 4600);
  }
  function refresh(message, result) {
    setRevision(v => v + 1);
    if (message) notify(result?.publication?.synchronized === false ? text.publishPending : message);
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

  function login(event, register = false) {
    event.preventDefault();
    const fields = event.currentTarget.elements;
    const username = fields.namedItem("username").value;
    const password = fields.namedItem("password").value;
    fields.namedItem("password").value = "";
    task.run(async () => {
      const credentials = { username, password };
      let signedIn;
      if (publicSite) {
        signedIn = await api(register ? "/api/auth/register" : "/api/auth/login", {
          method: "POST", body: register ? { ...credentials, privacy: fields.namedItem("privacy").checked, language } : credentials,
        });
      } else {
        const { nonce, csrfToken } = await api("/api/auth/challenge", { method: "POST" });
        signedIn = await api("/api/auth/local", { method: "POST", body: { ...credentials, nonce, csrfToken } });
      }
      ++serial.current;
      const next = await readSession();
      if (next.member?.user.id !== signedIn.user.id) {
        throw new Error(text.sessionError);
      }
      setSession(next);
      setRegister(false);
      setAccount(false);
      setWriting(account === "write");
      channel.current?.postMessage("updated");
      refresh(text.loggedIn);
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
      refresh(text.loggedOut);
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
      refresh(text.saved);
    });
  }
  function openAccount(intent) { task.clear(); setRegister(false); setAccount(intent === "write" ? "write" : true); }
  function closeAccount() { task.clear(); setAccount(false); }
  const can = permission => Boolean(admin?.permissions?.includes(permission));
  const value = { member, admin, can, ready, revision, refresh, notify, language, changeLanguage,
    openAccount, login, logout, register, toggleRegistration: () => { setRegister(!register); task.clear(); }, accountOpen: Boolean(account), verifyAdmin, writing, setWriting, authBusy: task.busy || !ready, authError: account ? "" : task.error };

  return <Site.Provider value={value}>
    {children}
    {notice && <div className="site-notice" role="status">{notice}</div>}
    {account && <Modal title={member ? text.title : register ? text.register : text.login} close={closeAccount} busy={task.busy}>
      {!ready ? <p>{text.checking}</p> : <>
        {member && <form className="fields" key={member.user.id} onSubmit={updateProfile}>
          {publicSite && <AccountVerification user={member.user} />}
          <label>{text.nickname}<input name="nickname" required maxLength="40" defaultValue={member.user.nickname} /></label>
          <label>{text.language}<select name="preferredLanguage" defaultValue={member.user.preferredLanguage}><Languages /></select></label>
          <div className="actions"><button disabled={task.busy} className="solid">{text.save}</button>
            <a href="#mine" onClick={closeAccount}>{nav.activity}</a>
            <button type="button" disabled={task.busy} onClick={logout}>{text.logout}</button></div>
        </form>}
        {!member && <LoginForm focusUsername />}
      </>}
      <ErrorLine error={task.error} />
    </Modal>}
  </Site.Provider>;
}

function AccountVerification({ user }) {
  const { account: text } = useText();
  const [status, setStatus] = useState("");
  const identifiers = verificationText(user, text);
  if (!identifiers) return <ErrorLine error={text.sessionError} />;

  async function copy() {
    setStatus("copying");
    try {
      await navigator.clipboard.writeText(identifiers);
      setStatus("copied");
    } catch {
      setStatus("copyFailed");
    }
  }

  return <div className="verification">
    <dl>
      <dt className="quiet">{text.loginName}</dt><dd><bdi>{user.username}</bdi></dd>
      <dt className="quiet">{text.identifier}</dt><dd><bdi>{user.id}</bdi></dd>
    </dl>
    <p className="quiet">{text.shareSafely}</p>
    <button type="button" onClick={copy} disabled={status === "copying"}>{text.copyIdentifiers}</button>
    <p role="status" className={status === "copyFailed" ? "problem" : "quiet"}>{text[status]}</p>
  </div>;
}

function LoginForm({ focusUsername = false }) {
  const { login, authBusy, register, toggleRegistration } = useSite();
  const { account: text, errors, common } = useText();
  const config = useData(publicSite ? "/api/auth/config" : null);
  if (publicSite && (config.error || (config.data && !config.data.configured))) return <div className="actions">
    <p role="alert">{errors.UNAVAILABLE}</p>
    <button type="button" onClick={config.reload}>{common.retry}</button>
  </div>;
  if (publicSite && !config.data) return <p role="status">{text.checkingShort}</p>;
  return <form className="fields sign-in" method="post" onSubmit={event => login(event, register)} aria-busy={authBusy} key={String(register)}>
    {publicSite && <p className="quiet">{text.rules}</p>}
    <label>{text.username}
      <input name="username" type="text" required maxLength={publicSite ? 32 : 64} pattern={publicSite ? "[A-Za-z0-9_]{4,32}" : undefined} autoComplete="username" autoFocus={focusUsername}
        autoCapitalize="none" spellCheck={false} disabled={authBusy} />
    </label>
    <label>{text.password}
      <input name="password" type="password" required maxLength={128}
        minLength={publicSite ? 12 : undefined} autoComplete={register ? "new-password" : "current-password"} disabled={authBusy} />
    </label>
    {register && <label className="check"><input type="checkbox" name="privacy" required disabled={authBusy} />{text.consent}</label>}
    <button type="submit" className="solid" disabled={authBusy}>{authBusy ? text.loggingIn : register ? text.register : text.login}</button>
    {publicSite && <button type="button" onClick={toggleRegistration} disabled={authBusy}>{register ? text.login : text.register}</button>}
  </form>;
}

export function Gate({ adminOnly = false }) {
  const { ready, member, authBusy, authError, accountOpen, logout, verifyAdmin } = useSite();
  const { account: text } = useText();
  if (!ready) return <p role="status">{text.checkingShort}</p>;
  return <section className="panel gate">
    <h2>{adminOnly ? "관리자 인증" : text.gate}</h2>
    {!member && <>
      {publicSite && adminOnly && <p className="quiet">접수 담당자 계정으로 로그인해 주세요.</p>}
      {!publicSite && <p className="quiet">{adminOnly ? "운영자 계정으로 로그인한 후 관리자 코드를 입력해 주세요."
        : text.gateText}</p>}
      {!accountOpen && <LoginForm />}
    </>}
    {member && adminOnly && <>
      <div className="actions"><span>현재 계정 · {member.user.nickname}</span>
        <button type="button" disabled={authBusy} onClick={logout}>로그아웃</button></div>
      <p className="quiet">일반 회원으로 로그인했다면 로그아웃 후 운영자 계정으로 다시 로그인해 주세요.</p>
      {!publicSite && <form onSubmit={verifyAdmin} className="fields" method="post" autoComplete="off">
        <label>관리자 코드<input name="code" type="password" required maxLength={128} autoComplete="off" /></label>
        <button className="solid" disabled={authBusy}>인증하고 입장</button>
      </form>}
    </>}
    <ErrorLine error={authError} />
  </section>;
}
