import { preview } from "vite";
import { Readable } from "node:stream";
import { connect } from "../server/db.js";
import { migrate } from "./migrate.mjs";
import api from "../api/index.js";

// Standalone loopback preview with the real API and a persistent development DB.
// Never load credentials for a hosted DB in this process.
const origin = "http://127.0.0.1:8795";
process.env.NODE_ENV = "development";
process.env.TURSO_DATABASE_URL = "file:./.mli-development.sqlite";
process.env.BETTER_AUTH_SECRET = crypto.randomUUID() + crypto.randomUUID();
const local = connect(process.env);
await migrate(local, "development");
local.close();

await preview({
  mode: "public-site", build: { outDir: "dist/mli-korea-van" },
  preview: { host: "127.0.0.1", port: 8795, strictPort: true },
  plugins: [{
    name: "local-service",
    configurePreviewServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith("/api/")) return next();
        const request = new Request(origin + req.url, {
          method: req.method, headers: req.headers,
          ...(!["GET", "HEAD"].includes(req.method) && { body: Readable.toWeb(req), duplex: "half" }),
        });
        const response = await api.fetch(request);
        res.writeHead(response.status, { ...Object.fromEntries(response.headers), "set-cookie": response.headers.getSetCookie() });
        res.end(await response.text());
      });
    },
  }],
});
console.log(origin);
