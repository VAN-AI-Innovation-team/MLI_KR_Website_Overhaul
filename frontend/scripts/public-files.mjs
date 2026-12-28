import { copyFileSync, readFileSync, writeFileSync } from "node:fs";

// Finishes the public build. Vercel serves 404.html with status 404 for every address that
// no rewrite in vercel.json matches, and React then shows the not-found page.
const root = new URL("../", import.meta.url);
const output = new URL("dist/mli-korea-van/", root);
copyFileSync(new URL("index.html", output), new URL("404.html", output));

// A manual deployment uploads the finished folder, so it needs the same routes and headers
// but must not install or build again.
if (process.argv.includes("--with-config")) {
  const config = JSON.parse(readFileSync(new URL("vercel.json", root), "utf8"));
  for (const key of ["installCommand", "buildCommand", "outputDirectory"]) delete config[key];
  writeFileSync(new URL("vercel.json", output), JSON.stringify(config, null, 2) + "\n");
}
