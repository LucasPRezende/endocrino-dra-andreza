import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");

function loadApp(options = {}) {
  const dom = new JSDOM(html, {
    runScripts: "dangerously",
    url: "https://draandrezamoreira.vet.br/",
    ...options
  });
  return {
    dom,
    window: dom.window,
    document: dom.window.document,
    app: dom.window.EndocrinoApp
  };
}

describe("WhatsApp CTAs e Rastreamento", () => {
  it("sanitizePhone remove máscaras e mantém apenas dígitos", () => {
    const { app } = loadApp();
    assert.equal(app.sanitizePhone("+55 (24) 99999-1234"), "5524999991234");
    assert.equal(app.sanitizePhone(""), "");
    assert.equal(app.sanitizePhone(null), "");
  });

  it("buildWhatsAppUrl gera link wa.me válido com texto UTF-8 codificado", () => {
    const { app } = loadApp();
    const url = app.buildWhatsAppUrl("(24) 98888-7777", "Olá, Andreza! Atenção: cão.");
    assert.equal(
      url,
      "https://wa.me/24988887777?text=Ol%C3%A1%2C%20Andreza!%20Aten%C3%A7%C3%A3o%3A%20c%C3%A3o."
    );
    assert.equal(app.buildWhatsAppUrl("", "Olá"), "#");
  });

  it("getCtaMessage diferencia mensagens de Tutores e Veterinários Parceiros", () => {
    const { app } = loadApp();
    const heroMsg = app.getCtaMessage("hero", "tutor");
    const sintomasMsg = app.getCtaMessage("sintomas", "tutor");
    const flutuanteMsg = app.getCtaMessage("flutuante", "tutor");
    const clinicasMsg = app.getCtaMessage("clinicas", "veterinario");

    assert.notEqual(heroMsg, clinicasMsg);
    assert.notEqual(heroMsg, sintomasMsg);
    assert.equal(
      sintomasMsg,
      "Olá, M. V. Andreza! Tudo bem?\nTenho observado alguns sinais no meu pet que podem estar relacionados a alterações hormonais e gostaria de saber como faço para agendar uma avaliação com você.\nDesde já, agradeço pela atenção!"
    );
    assert.match(heroMsg, /pet/i);
    assert.match(sintomasMsg, /sinais/i);
    assert.match(flutuanteMsg, /cão ou gato/i);
    assert.match(clinicasMsg, /médico-veterinário|clínica parceira|atendimento volante|encaminhamento/i);

    for (const msg of [heroMsg, sintomasMsg, flutuanteMsg, clinicasMsg]) {
      assert.equal(/\bDra?\./i.test(msg), false, "Mensagens de WhatsApp não devem usar Dr./Dra.");
    }
  });

  it("todos os CTAs exigidos (hero, sintomas, clinicas, flutuante, header) recebem wa.me e atributos seguros", () => {
    const { document } = loadApp();
    const requiredCtas = ["hero", "sintomas", "clinicas", "flutuante", "header", "rodape"];

    for (const ctaName of requiredCtas) {
      const el = document.querySelector(`[data-cta="${ctaName}"]`);
      assert.ok(el, `Esperado elemento [data-cta="${ctaName}"] no DOM`);

      const href = el.getAttribute("href");
      assert.ok(
        href && href.startsWith("https://wa.me/5522988576830?text="),
        `CTA ${ctaName} deve abrir wa.me/5522988576830`
      );
      assert.equal(el.getAttribute("target"), "_blank");
      assert.equal(el.getAttribute("rel"), "noopener noreferrer");

      const decodedText = decodeURIComponent(href.split("?text=")[1] || "");
      assert.ok(decodedText.length > 15, `CTA ${ctaName} deve conter mensagem pré-preenchida`);
    }

    const clinicasEl = document.querySelector('[data-cta="clinicas"]');
    assert.equal(clinicasEl.getAttribute("data-audience"), "veterinario");
    const clinicasMsg = decodeURIComponent(clinicasEl.getAttribute("href").split("?text=")[1]);
    assert.match(clinicasMsg, /volante|encaminhamento|clínica parceira/i);

    const heroEl = document.querySelector('[data-cta="hero"]');
    assert.equal(heroEl.getAttribute("data-audience"), "tutor");
  });

  it("listener dispara evento whatsapp_click no dataLayer identificando data-cta e cria dataLayer automaticamente", () => {
    const { window, document } = loadApp();
    assert.equal(window.dataLayer, undefined);

    const events = [];
    document.addEventListener("cta:click", (e) => {
      events.push(e.detail);
    });

    const clinicasBtn = document.querySelector('[data-cta="clinicas"]');
    clinicasBtn.addEventListener("click", (e) => e.preventDefault());
    clinicasBtn.click();

    const heroSpan = document.querySelector('[data-cta="hero"] span');
    document.querySelector('[data-cta="hero"]').addEventListener("click", (e) => e.preventDefault());
    heroSpan.click();

    const flutuanteBtn = document.querySelector('[data-cta="flutuante"]');
    flutuanteBtn.addEventListener("click", (e) => e.preventDefault());
    flutuanteBtn.click();

    assert.equal(events.length, 3);
    assert.equal(events[0].cta, "clinicas");
    assert.equal(events[1].cta, "hero");
    assert.equal(events[2].cta, "flutuante");

    assert.ok(Array.isArray(window.dataLayer));
    assert.equal(window.dataLayer.length, 3);
    assert.deepEqual({ ...window.dataLayer[0] }, {
      event: "whatsapp_click",
      cta_section: "clinicas",
      cta_audience: "veterinario"
    });
    assert.deepEqual({ ...window.dataLayer[1] }, {
      event: "whatsapp_click",
      cta_section: "hero",
      cta_audience: "tutor"
    });
    assert.deepEqual({ ...window.dataLayer[2] }, {
      event: "whatsapp_click",
      cta_section: "flutuante",
      cta_audience: "tutor"
    });
  });

  it("contém bloco comentado pronto para GA4 e GTM ao final de index.html sem scripts externos ativos", () => {
    const { document } = loadApp();

    const tailHtml = html.slice(-2000);
    assert.match(tailHtml, /googletagmanager\.com\/gtag\/js\?id=G-XXXXXXXXXX/);
    assert.match(tailHtml, /gtag\('config', 'G-XXXXXXXXXX'\)/);
    assert.match(tailHtml, /googletagmanager\.com\/gtm\.js\?id=/);
    assert.match(tailHtml, /GTM-XXXXXXX/);

    const externalScripts = document.querySelectorAll("script[src]");
    assert.equal(externalScripts.length, 0, "Nenhum script externo deve estar ativo enquanto comentado");
  });
});
