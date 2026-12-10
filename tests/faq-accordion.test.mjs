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

describe("Accordion de FAQ Acessível", () => {
  it("todos os itens iniciam recolhidos com atributos ARIA válidos", () => {
    const dom = loadDom();
    const doc = dom.window.document;
    const triggers = Array.from(doc.querySelectorAll("[data-faq-trigger]"));
    const panels = Array.from(doc.querySelectorAll("[data-faq-panel]"));

    assert.ok(triggers.length >= 6, "Deve haver pelo menos 6 perguntas no FAQ");
    assert.equal(triggers.length, panels.length);

    triggers.forEach((trigger) => {
      assert.equal(trigger.getAttribute("aria-expanded"), "false");
      const panelId = trigger.getAttribute("aria-controls");
      assert.ok(panelId);
      const panel = doc.getElementById(panelId);
      assert.ok(panel);
      assert.equal(panel.hidden, true);
      assert.equal(panel.getAttribute("role"), "region");
      assert.equal(panel.getAttribute("aria-labelledby"), trigger.id);
    });
  });

  it("clicar alterna abertura e fechamento em modo single-open", () => {
    const dom = loadDom();
    const doc = dom.window.document;
    const triggers = Array.from(doc.querySelectorAll("[data-faq-trigger]"));
    const first = triggers[0];
    const second = triggers[1];
    const firstPanel = doc.getElementById(first.getAttribute("aria-controls"));
    const secondPanel = doc.getElementById(second.getAttribute("aria-controls"));

    first.click();
    assert.equal(first.getAttribute("aria-expanded"), "true");
    assert.equal(firstPanel.hidden, false);

    second.click();
    assert.equal(first.getAttribute("aria-expanded"), "false");
    assert.equal(firstPanel.hidden, true);
    assert.equal(second.getAttribute("aria-expanded"), "true");
    assert.equal(secondPanel.hidden, false);

    second.click();
    assert.equal(second.getAttribute("aria-expanded"), "false");
    assert.equal(secondPanel.hidden, true);
  });

  it("navegação por teclado (ArrowDown, ArrowUp, Home, End) move foco corretamente", () => {
    const dom = loadDom();
    const { KeyboardEvent } = dom.window;
    const doc = dom.window.document;
    const triggers = Array.from(doc.querySelectorAll("[data-faq-trigger]"));
    const lastIdx = triggers.length - 1;

    triggers[0].focus();
    assert.equal(doc.activeElement, triggers[0]);

    triggers[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    assert.equal(doc.activeElement, triggers[1]);

    triggers[1].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    assert.equal(doc.activeElement, triggers[0]);

    triggers[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    assert.equal(doc.activeElement, triggers[lastIdx], "ArrowUp no primeiro deve circular para o último");

    triggers[lastIdx].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    assert.equal(doc.activeElement, triggers[0], "ArrowDown no último deve circular para o primeiro");

    triggers[0].dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    assert.equal(doc.activeElement, triggers[lastIdx]);

    triggers[lastIdx].dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    assert.equal(doc.activeElement, triggers[0]);
  });
});
