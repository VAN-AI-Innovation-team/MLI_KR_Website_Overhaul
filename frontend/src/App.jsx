import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";
import { SiteProvider, useSite } from "./site/SiteProvider.jsx";
import { TextLanguage, useText } from "./i18n/index.js";
import { boardTypes, normalizeLocation, publicPath, sitePage } from "./site/routes.js";
import Layout from "./components/Layout.jsx";
import { InfoDialogProvider } from "./components/InfoDialog.jsx";
import Guide from "./components/home/Guide.jsx";
import { DEFAULT_LANGUAGE, LANGUAGES } from "./i18n/languages.js";
import About from "./components/home/About.jsx";
import Theory from "./components/home/Theory.jsx";
import Profile from "./components/home/Profile.jsx";
import Programs from "./components/home/Programs.jsx";
import Newsroom from "./components/home/Newsroom.jsx";
import Contact from "./components/home/Contact.jsx";

const Workspace = lazy(() => import("./site/Workspace.jsx"));

function SiteContent({ hash, setHash, language, changeLanguage, pendingPrompt, setPendingPrompt, askPerspective, autoPlay }) {
  const text = useText();
  const { member, admin, revision } = useSite();
  const section = hash.split("/")[0];
  const inside = Object.hasOwn(boardTypes, section) || ["mine", "admin", "faq", "materials"].includes(section) || (section === "pages" && Boolean(sitePage(hash.replace("pages", ""))));
  useEffect(() => {
    function sync() {
      const page = normalizeLocation(new URL(location.href));
      if (!location.hash && page.language) changeLanguage(page.language);
      setHash(page.hash || "home");
    }
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, [changeLanguage, setHash]);
  useEffect(() => { if (!inside) document.title = text.site; }, [inside, text]);
  useLayoutEffect(() => {
    // Canonical, reloadable addresses without a document navigation or losing the home conversation.
    const path = inside && publicPath(hash, language);
    const url = path || "/" + (hash ? "#" + hash : "");
    if (location.pathname + location.hash !== url) history.replaceState(null, "", url);
  }, [hash, inside, language]);
  useLayoutEffect(() => {
    if (inside || !hash || hash === "home") {
      window.scrollTo({ top: 0, behavior: "instant" });
    } else {
      document.getElementById(hash)?.scrollIntoView({ behavior: "instant" });
    }
  }, [hash, inside]);

  return <>
    <div id="home" hidden={inside}>
      <Guide question={pendingPrompt} onQuestion={setPendingPrompt} language={language} autoPlay={autoPlay} />
      <div className="home-sections">
        <About />
        <Theory onAsk={askPerspective} />
        <Profile />
        <Programs />
        <Newsroom language={language} revision={revision} />
        <Contact />
      </div>
    </div>
    {inside && <Suspense fallback={<p className="container" role="status">{text.common.loading}</p>}>
      <Workspace key={(member?.user.id ?? "guest") + (admin?.role ?? "")} hash={hash} />
    </Suspense>}
  </>;
}

export default function App({ initial }) {
  const [hash, setHash] = useState(() => location.hash.slice(1));
  const [pendingPrompt, setPendingPrompt] = useState("");
  const [language, setLanguage] = useState(() => {
    if (initial.language) return initial.language;
    try {
      const saved = sessionStorage.getItem("mli-language");
      if (LANGUAGES.some(item => item.code === saved)) return saved;
    } catch { /* Browser storage is optional. */ }
    return DEFAULT_LANGUAGE;
  });
  useEffect(() => {
    try { sessionStorage.setItem("mli-language", language); } catch { /* Keep the in-memory selection. */ }
  }, [language]);

  // Screen readers, fonts and API error messages all follow the document language.
  useLayoutEffect(() => { document.documentElement.lang = language; }, [language]);

  const askPerspective = (prompt) => {
    setPendingPrompt(prompt);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("chat")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  return (
    <TextLanguage value={language}><SiteProvider showLogin={initial.modal === "login"} language={language} changeLanguage={setLanguage}>
      <InfoDialogProvider initial={initial.modal}>
        <Layout language={language} onLanguageChange={setLanguage} page={hash}>
          <SiteContent hash={hash} setHash={setHash} autoPlay={initial.autoPlay} changeLanguage={setLanguage} {...{ language, pendingPrompt, setPendingPrompt, askPerspective }} />
        </Layout>
      </InfoDialogProvider>
    </SiteProvider></TextLanguage>
  );
}
