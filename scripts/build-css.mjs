import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const htmlPath = path.join(rootDir, "index.html");
const inputCssPath = path.join(rootDir, "src", "input.css");
const tmpCssPath = path.join(rootDir, ".tmp-tailwind.css");

const START_MARKER = "/* TAILWIND:START */";
const END_MARKER = "/* TAILWIND:END */";

function buildCss() {
  if (!fs.existsSync(htmlPath)) {
    throw new Error(`index.html não encontrado em ${htmlPath}`);
  }

  const originalHtml = fs.readFileSync(htmlPath, "utf8");
  const startIdx = originalHtml.indexOf(START_MARKER);
  const endIdx = originalHtml.indexOf(END_MARKER);

  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(
      `Marcadores ${START_MARKER} e ${END_MARKER} não encontrados dentro de <style id="tailwind-styles"> em index.html`
    );
  }

  // Limpa o CSS anteriormente injetado antes de escanear o index.html para evitar tokens obsoletos
  const strippedHtml =
    originalHtml.slice(0, startIdx + START_MARKER.length) +
    originalHtml.slice(endIdx);
  fs.writeFileSync(htmlPath, strippedHtml, "utf8");

  try {
    const cliBin = path.join(
      rootDir,
      "node_modules",
      "@tailwindcss",
      "cli",
      "dist",
      "index.mjs"
    );

    execFileSync(
      process.execPath,
      [cliBin, "-i", inputCssPath, "-o", tmpCssPath, "--minify"],
      { cwd: rootDir, stdio: "inherit" }
    );

    const compiledCss = fs.readFileSync(tmpCssPath, "utf8").trim();
    if (!compiledCss) {
      throw new Error("CSS compilado está vazio.");
    }

    const updatedHtml =
      originalHtml.slice(0, startIdx + START_MARKER.length) +
      compiledCss +
      originalHtml.slice(endIdx);

    fs.writeFileSync(htmlPath, updatedHtml, "utf8");
    const sizeKb = (Buffer.byteLength(compiledCss, "utf8") / 1024).toFixed(2);
    console.log(`CSS compilado e injetado com sucesso (${sizeKb} KB minificado).`);
  } catch (err) {
    // Restaura o HTML original em caso de falha na compilação
    fs.writeFileSync(htmlPath, originalHtml, "utf8");
    throw err;
  } finally {
    if (fs.existsSync(tmpCssPath)) {
      fs.unlinkSync(tmpCssPath);
    }
  }
}

buildCss();
