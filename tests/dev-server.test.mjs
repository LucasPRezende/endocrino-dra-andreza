import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createStaticServer, resolveSafePath } from "../scripts/dev-server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

describe("Servidor Estático Local (scripts/dev-server.mjs)", () => {
  it("resolveSafePath mapeia / para index.html, permite assets e bloqueia path traversal", () => {
    assert.equal(resolveSafePath(rootDir, "/"), path.join(rootDir, "index.html"));
    assert.equal(
      resolveSafePath(rootDir, "/assets/img/dra-andreza.webp?v=1"),
      path.join(rootDir, "assets", "img", "dra-andreza.webp")
    );
    assert.equal(resolveSafePath(rootDir, "/../package.json"), null);
    assert.equal(resolveSafePath(rootDir, "/%2e%2e/package.json"), null);
  });

  it("serve index.html, dra-andreza.webp, robots.txt, sitemap.xml e retorna 404 para rota inexistente", async () => {
    const server = createStaticServer(rootDir);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

    try {
      const { port } = server.address();
      const base = `http://127.0.0.1:${port}`;

      const homeRes = await fetch(`${base}/`);
      assert.equal(homeRes.status, 200);
      assert.match(homeRes.headers.get("content-type"), /^text\/html/);
      const homeText = await homeRes.text();
      assert.match(homeText, /Dra\. Andreza Moreira/);

      const imgRes = await fetch(`${base}/assets/img/dra-andreza.webp`);
      assert.equal(imgRes.status, 200);
      assert.equal(imgRes.headers.get("content-type"), "image/webp");

      const robotsRes = await fetch(`${base}/robots.txt`);
      assert.equal(robotsRes.status, 200);
      assert.match(robotsRes.headers.get("content-type"), /^text\/plain/);

      const sitemapRes = await fetch(`${base}/sitemap.xml`);
      assert.equal(sitemapRes.status, 200);
      assert.match(sitemapRes.headers.get("content-type"), /^application\/xml/);

      const notFoundRes = await fetch(`${base}/nao-existe.html`);
      assert.equal(notFoundRes.status, 404);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
