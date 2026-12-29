// 원본 사이트 (기획 4장). 설명은 messages 의 sources 와 같은 순서다.
export const SOURCE_SITES = [
  "https://maxwellleadership.institute/",
  "https://kenneth-maxwell-nance.com/",
  "https://lgt.academy/",
];
export const HEADQUARTERS_CONTACT = "https://maxwellleadership.institute/contact/";

// 본부가 공개한 정보만 둔다. 항목별 출처와 비워 둔 항목은 docs/organization-info.md 에 있다.
export const HEADQUARTERS = {
  name: "Maxwell Leadership Institute® (MLI)",
  about: "https://maxwellleadership.institute/about-maxwell-leadership-institute-mli/",
  mission: "To help make leadership the best that it can be in our lifetime.",
  founder: "Kenneth-Maxwell Nance",
  founderSource: "https://kenneth-maxwell-nance.com/2026/10/12/a-multifaceted-intervention-for-republic-of-korea-crises/",
  // messages 의 pages.contact.emails 와 같은 순서다.
  emails: ["research", "development", "collaboration", "consulting"].map(name => name + "@maxwellleadership.institute"),
};
