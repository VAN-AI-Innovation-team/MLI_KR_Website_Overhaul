import { useEffect, useRef, useState } from "react";
import { NAV_ITEMS } from "../data/navigation.js";
import { useText } from "../i18n/index.js";
import { useInfoDialog } from "./InfoDialog.jsx";

// 상단 메뉴 (기획 5-1). 좁은 화면에서는 메뉴 버튼으로 연다.
export default function Header({ page = "" }) {
  const { nav, site } = useText();
  const board = page.split("/")[0];
  const [open, setOpen] = useState(false);
  const dialog = useInfoDialog();
  const toggleRef = useRef(null);

  // Esc로 닫고, 메뉴 밖을 누르면 닫는다
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    const onPointerDown = (event) => {
      if (!event.target.closest(".site-header")) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  // 화면이 넓어지면 열린 상태를 정리한다
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1101px)");
    const onChange = () => {
      if (query.matches) setOpen(false);
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return (
    <header className="site-header">
      <div className="container site-header__inner">
        <a className="brand" href="#home" onClick={() => setOpen(false)}>
          {site}
        </a>

        <button
          ref={toggleRef}
          type="button"
          className="menu-toggle"
          aria-expanded={open}
          aria-controls="main-nav"
          onClick={() => setOpen((value) => !value)}
        >
          {nav.menu}
        </button>

        <nav id="main-nav" className="main-nav" aria-label={nav.label} data-open={open}>
          <ul className="main-nav__list">
            {NAV_ITEMS.map((item) => (
              <li key={item.key}>
                <a className="main-nav__link"
                  href={item.href}
                  aria-current={item.pages.includes(page) || item.pages.includes(board) ? "page" : undefined}
                  onClick={() => setOpen(false)}>
                  {nav[item.key]}
                </a>
              </li>
            ))}
            <li>
              <button
                type="button"
                className="button button--primary"
                onClick={() => {
                  setOpen(false);
                  dialog.open("consultation");
                }}
              >
                {nav.consultation}
              </button>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}
