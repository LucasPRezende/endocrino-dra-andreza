import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");

describe("Estrutura Semântica, Diretrizes Visuais, SEO e Assets", () => {
  const dom = new JSDOM(html);
  const doc = dom.window.document;

  it("apresenta as 9 seções exatamente na ordem especificada", () => {
    const orderedIds = [
      "site-header",
      "inicio",
      "sintomas",
      "condicoes",
      "como-funciona",
      "veterinarios",
      "sobre",
      "faq",
      "rodape"
    ];

    const elements = orderedIds.map((id) => {
      const el = doc.getElementById(id);
      assert.ok(el, `Elemento #${id} deve existir`);
      return el;
    });

    for (let i = 0; i < elements.length - 1; i++) {
      const rel = elements[i].compareDocumentPosition(elements[i + 1]);
      const isFollowing = (rel & dom.window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
      assert.ok(isFollowing, `#${orderedIds[i]} deve aparecer antes de #${orderedIds[i + 1]}`);
    }
  });

  it("respeita paleta de cores, fontes Google Fonts e alto contraste nos botões #10B981", () => {
    const styleTag = doc.getElementById("tailwind-styles");
    assert.ok(styleTag && styleTag.textContent.length > 500, "CSS Tailwind deve estar compilado e inlined");
    assert.equal(html.includes("cdn.tailwindcss.com"), false, "Não deve depender de CDN runtime do Tailwind");

    for (const hex of ["#512462", "#F3ECF6", "#FAFAFA", "#1E293B", "#10B981"]) {
      assert.ok(html.includes(hex), `Paleta deve conter a cor ${hex}`);
    }

    assert.match(html, /fonts\.googleapis\.com.*Plus\+Jakarta\+Sans/);
    assert.match(html, /fonts\.googleapis\.com.*Inter/);
    assert.match(html, /rel="preload" as="style"/);

    const emeraldButtons = Array.from(doc.querySelectorAll('[class*="bg-[#10B981]"]'));
    assert.ok(emeraldButtons.length >= 4);
    emeraldButtons.forEach((btn) => {
      const cls = btn.getAttribute("class") || "";
      assert.equal(cls.includes("text-white"), false, "CTA em #10B981 não pode usar texto branco de baixo contraste");
      assert.ok(cls.includes("text-[#03261F]"), "CTA em #10B981 deve usar texto escuro de alto contraste");
    });
  });

  it("Hero tem H1 único para SEO local, selos de atendimento e foto vertical reservada", () => {
    const h1s = doc.querySelectorAll("h1");
    assert.equal(h1s.length, 1);
    assert.match(h1s[0].textContent, /Volta Redonda/i);
    assert.match(h1s[0].textContent, /Sul Fluminense/i);

    const heroText = doc.getElementById("inicio").textContent;
    assert.match(heroText, /Cães e Gatos/i);
    assert.match(heroText, /Clínicas Parceiras e Domiciliar/i);

    const photo = doc.getElementById("doctor-photo");
    assert.ok(photo);
    assert.equal(photo.getAttribute("src"), "assets/img/dra-andreza.webp");
    assert.equal(photo.getAttribute("width"), "800");
    assert.equal(photo.getAttribute("height"), "1000");
    assert.equal(photo.getAttribute("fetchpriority"), "high");
  });

  it("contém 6 cards de sinais clínicos, 5 condições clínicas e 4 etapas de consulta", () => {
    const symptomCards = doc.querySelectorAll("[data-symptom-card]");
    assert.equal(symptomCards.length, 6);

    const conditionCards = doc.querySelectorAll("[data-condition-card]");
    assert.equal(conditionCards.length, 5);
    const conditionsText = doc.getElementById("condicoes").textContent;
    for (const term of [
      "Diabetes",
      "Cushing",
      "Hiperadrenocorticismo",
      "Hipotireoidismo",
      "Hipertireoidismo Felino",
      "Obesidade"
    ]) {
      assert.ok(conditionsText.includes(term), `Condições devem mencionar ${term}`);
    }

    const stepCards = doc.querySelectorAll("[data-step-card]");
    assert.equal(stepCards.length, 4);
  });

  it("seção de Veterinários Parceiros destaca atendimento volante, encaminhamento e contra-referência ética", () => {
    const vetText = doc.getElementById("veterinarios").textContent;
    assert.match(vetText, /atendimento volante/i);
    assert.match(vetText, /encaminhamento/i);
    assert.match(vetText, /contra-referência ética/i);
  });

  it("seção Sobre possui placeholders editáveis de CRMV-RJ, currículo e especialização", () => {
    const sobre = doc.getElementById("sobre");
    assert.ok(sobre.querySelector('[data-editable="crmv"]'));
    assert.equal(sobre.querySelector('[data-editable="crmv"]').textContent.trim(), "CRMV-RJ Nº 17386");
    assert.ok(sobre.querySelector('[data-editable="curriculo"]'));
    assert.ok(sobre.querySelector('[data-editable="especializacao"]'));
    assert.match(sobre.textContent, /CRMV-RJ/);
    assert.match(sobre.textContent, /UFRRJ/);
    assert.match(sobre.textContent, /2021/);
    assert.match(sobre.textContent, /Unyleya/);
    assert.match(sobre.textContent, /NAUS/);
    assert.match(sobre.textContent, /UFRGS/);
    assert.match(sobre.textContent, /Patologia Clínica Veterinária/);
  });

  it("rodapé inclui cidades atendidas, links sociais e aviso legal do CFMV", () => {
    const footer = doc.getElementById("rodape");
    const cities = footer.querySelector("[data-served-cities]").textContent;
    assert.match(cities, /Volta Redonda/);
    assert.match(cities, /Barra Mansa/);
    assert.match(cities, /Resende/);

    assert.ok(footer.querySelector('[data-social="instagram"]'));
    const emailLink = footer.querySelector('[data-social="email"]');
    assert.ok(emailLink);
    assert.equal(emailLink.getAttribute("href"), "mailto:andreza.moreiras.vet@gmail.com");
    assert.equal(footer.querySelector('[data-editable="crmv-footer"]').textContent.trim(), "CRMV-RJ Nº 17386");

    const cfmv = footer.querySelector("[data-cfmv-notice]").textContent;
    assert.match(cfmv, /CFMV/);
  });

  it("JSON-LD é válido e inclui VeterinaryCare e FAQPage", () => {
    const ldScript = doc.querySelector('script[type="application/ld+json"]');
    assert.ok(ldScript);
    const data = JSON.parse(ldScript.textContent);
    const types = (data["@graph"] || []).map((item) => item["@type"]);
    assert.ok(types.includes("VeterinaryCare"));
    assert.ok(types.includes("FAQPage"));
  });

  it("arquivos WebP (foto e logotipos) existem com cabeçalho RIFF/WEBP válido e estão no header/rodapé", () => {
    for (const relPath of [
      "assets/img/dra-andreza.webp",
      "assets/img/logo-simbolo.webp",
      "assets/img/logo-completa.webp"
    ]) {
      const fullPath = path.join(rootDir, relPath);
      assert.ok(fs.existsSync(fullPath), `${relPath} deve existir`);
      const buf = fs.readFileSync(fullPath);
      assert.ok(buf.length > 100);
      assert.equal(buf.toString("ascii", 0, 4), "RIFF");
      assert.equal(buf.toString("ascii", 8, 12), "WEBP");
    }

    assert.ok(
      doc.querySelector('#site-header img[src="assets/img/logo-simbolo.webp"]'),
      "Header deve exibir o emblema oficial da marca"
    );
    assert.ok(
      doc.querySelector('#rodape img[src="assets/img/logo-completa.webp"]'),
      "Rodapé deve exibir a logo completa oficial da marca"
    );
  });

  it("não utiliza o título Dr./Dra. nos textos visíveis nem no title/description", () => {
    const title = doc.querySelector("title")?.textContent || "";
    const description = doc.querySelector('meta[name="description"]')?.getAttribute("content") || "";
    const bodyText = doc.body?.textContent || "";

    assert.equal(/\bDra?\./i.test(title), false, "Title não deve conter Dr./Dra.");
    assert.equal(/\bDra?\./i.test(description), false, "Description não deve conter Dr./Dra.");
    assert.equal(/\bDra?\./i.test(bodyText), false, "Texto visível do body não deve conter Dr./Dra.");
    assert.match(bodyText, /Médica Veterinária/);
  });

  it("usa terminologia Sinais Clínicos, CTA 'Agendar uma consulta' e exibe referência bibliográfica", () => {
    const navLink = doc.querySelector('#site-header nav[aria-label="Navegação principal"] a[href="#sintomas"]');
    assert.equal(navLink?.textContent.trim(), "Sinais Clínicos");

    const ctaLink = doc.querySelector('[data-cta="sintomas"]');
    assert.equal(ctaLink?.textContent.trim(), "Agendar uma consulta");

    const reference = doc.querySelector("#sintomas [data-clinical-reference]");
    assert.ok(reference, "Deve exibir referência bibliográfica na seção #sintomas");
    const refText = reference.textContent;
    assert.match(refText, /MOONEY/i);
    assert.match(refText, /PETERSON/i);
    assert.match(refText, /Manual de Endocrinologia em Cães e Gatos/i);
    assert.match(refText, /Roca/i);
    assert.match(refText, /2015/);

    const visibleBody = doc.body.cloneNode(true);
    visibleBody.querySelectorAll("script, style").forEach((el) => el.remove());
    const visibleText = visibleBody.textContent || "";
    const title = doc.querySelector("title")?.textContent || "";
    const description = doc.querySelector('meta[name="description"]')?.getAttribute("content") || "";

    assert.equal(/\bsintomas?\b/i.test(visibleText), false, "Texto visível não deve conter sintoma/sintomas");
    assert.equal(/\bsintomas?\b/i.test(title), false, "Title não deve conter sintoma/sintomas");
    assert.equal(/\bsintomas?\b/i.test(description), false, "Description não deve conter sintoma/sintomas");
  });
});
