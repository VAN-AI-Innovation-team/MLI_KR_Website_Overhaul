import "../../styles/pages.css";
import { useText } from "../../i18n/index.js";
import AboutPage from "./AboutPage.jsx";
import ProgramsPage from "./ProgramsPage.jsx";
import ContactPage from "./ContactPage.jsx";

const PAGES = { about: AboutPage, programs: ProgramsPage, contact: ContactPage };

export default function Page({ name }) {
  const { pages } = useText();
  const Content = PAGES[name];
  return <div className="info-page">
    <p className="page-lead">{pages[name].lead}</p>
    <Content />
  </div>;
}
