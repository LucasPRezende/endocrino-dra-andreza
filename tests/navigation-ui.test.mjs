import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");

function loadDom() {
  return new JSDOM(html, {
    runScripts: "dangerously",
    url: "https://draandrezamoreira.vet.br/"
  });
}

describe("Navegação, Header Sticky, Fallback de Foto e Rodapé", () => {
  it("menu mobile inicia fechado, alterna ao clicar e fecha no clique de link ou Escape", () => {
    const dom = loadDom();
    const { KeyboardEvent } = dom.window;
    const doc = dom.window.document;

    const toggle = doc.getElementById("mobile-menu-toggle");
    const menu = doc.getElementById("mobile-menu");

    assert.equal(toggle.getAttribute("aria-expanded"), "false");
    assert.equal(menu.hidden, true);

    toggle.click();
    assert.equal(toggle.getAttribute("aria-expanded"), "true");
    assert.equal(menu.hidden, false);

    const firstLink = menu.querySelector("a[href]");
    assert.ok(firstLink);
    firstLink.click();
    assert.equal(toggle.getAttribute("aria-expanded"), "false");
    assert.equal(menu.hidden, true);

    toggle.click();
    assert.equal(menu.hidden, false);
    doc.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert.equal(toggle.getAttribute("aria-expanded"), "false");
    assert.equal(menu.hidden, true);
    assert.equal(doc.activeElement, toggle);
  });

  it("header sticky aplica e remove classe is-scrolled conforme scrollY", () => {
    const dom = loadDom();
    const win = dom.window;
    const header = win.document.getElementById("site-header");

    assert.equal(header.classList.contains("is-scrolled"), false);

    Object.defineProperty(win, "scrollY", { value: 48, writable: true, configurable: true });
    win.dispatchEvent(new win.Event("scroll"));
    assert.equal(header.classList.contains("is-scrolled"), true);

    Object.defineProperty(win, "scrollY", { value: 0, writable: true, configurable: true });
    win.dispatchEvent(new win.Event("scroll"));
    assert.equal(header.classList.contains("is-scrolled"), false);
  });

  it("fallback da foto exibe espaço reservado gracioso caso a imagem falhe ao carregar", () => {
    const dom = loadDom();
    const win = dom.window;
    const img = win.document.getElementById("doctor-photo");
    const fallback = win.document.getElementById("doctor-photo-fallback");

    assert.equal(img.hidden, false);
    assert.equal(fallback.hidden, true);

    img.dispatchEvent(new win.Event("error"));
    assert.equal(img.hidden, true);
    assert.equal(fallback.hidden, false);
  });

  it("initFooterYear atualiza o ano no rodapé", () => {
    const dom = loadDom();
    const win = dom.window;
    const yearEl = win.document.querySelector("[data-current-year]");

    win.EndocrinoApp.initFooterYear(win.document, new Date("2028-05-01T12:00:00Z"));
    assert.equal(yearEl.textContent, "2028");
  });
});
