import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");

describe("SEO Head, JSON-LD (@graph), Imagens, robots.txt e sitemap.xml", () => {
  const dom = new JSDOM(html);
  const doc = dom.window.document;

  it("meta tags essenciais: Title <= 60 chars, Description <= 155 chars, Canonical, Open Graph e Twitter Cards", () => {
    const title = doc.querySelector("title")?.textContent.trim() || "";
    assert.ok(title.length > 0 && title.length <= 60, `Title deve ter até 60 chars (atual: ${title.length})`);

    const description =
      doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() || "";
    assert.ok(
      description.length > 0 && description.length <= 155,
      `Meta description deve ter até 155 chars (atual: ${description.length})`
    );

    const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute("href");
    assert.equal(canonical, "https://definir-dominio.com.br/");

    const ogTitle = doc.querySelector('meta[property="og:title"]')?.getAttribute("content");
    const ogDescription = doc.querySelector('meta[property="og:description"]')?.getAttribute("content");
    const ogImage = doc.querySelector('meta[property="og:image"]')?.getAttribute("content");
    const ogLocale = doc.querySelector('meta[property="og:locale"]')?.getAttribute("content");
    const ogUrl = doc.querySelector('meta[property="og:url"]')?.getAttribute("content");

    assert.ok(ogTitle && ogTitle.length > 0);
    assert.ok(ogDescription && ogDescription.length > 0);
    assert.equal(ogImage, "https://definir-dominio.com.br/assets/img/dra-andreza.webp");
    assert.equal(ogLocale, "pt_BR");
    assert.equal(ogUrl, "https://definir-dominio.com.br/");

    const twCard = doc.querySelector('meta[name="twitter:card"]')?.getAttribute("content");
    const twTitle = doc.querySelector('meta[name="twitter:title"]')?.getAttribute("content");
    const twDesc = doc.querySelector('meta[name="twitter:description"]')?.getAttribute("content");
    const twImage = doc.querySelector('meta[name="twitter:image"]')?.getAttribute("content");

    assert.equal(twCard, "summary_large_image");
    assert.ok(twTitle && twTitle.length > 0);
    assert.ok(twDesc && twDesc.length > 0);
    assert.equal(twImage, "https://definir-dominio.com.br/assets/img/dra-andreza.webp");
  });

  it("JSON-LD @graph combina VeterinaryCare + Physician/Person com especialidade e as 6 cidades em areaServed", () => {
    const ldScript = doc.querySelector('script[type="application/ld+json"]');
    assert.ok(ldScript);
    const jsonLd = JSON.parse(ldScript.textContent);
    const graph = jsonLd["@graph"];
    assert.ok(Array.isArray(graph));

    const vetCare = graph.find((node) => node["@type"] === "VeterinaryCare");
    const specialist = graph.find(
      (node) =>
        Array.isArray(node["@type"]) &&
        node["@type"].includes("Physician") &&
        node["@type"].includes("Person")
    );

    assert.ok(vetCare, "Deve existir nó VeterinaryCare no @graph");
    assert.ok(specialist, "Deve existir nó Physician + Person no @graph");
    assert.equal(vetCare.medicalSpecialty, "Endocrinologia Veterinária");
    assert.equal(specialist.medicalSpecialty, "Endocrinologia Veterinária");
    assert.equal(specialist.name, "Dra. Andreza Moreira");

    const expectedCities = [
      "Volta Redonda",
      "Barra Mansa",
      "Resende",
      "Barra do Piraí",
      "Vassouras",
      "Miguel Pereira"
    ];

    for (const node of [vetCare, specialist]) {
      const cityNames = (node.areaServed || []).map((c) => c.name);
      assert.deepEqual(cityNames, expectedCities);
    }
  });

  it("JSON-LD FAQPage espelha exatamente as perguntas e respostas do accordion HTML", () => {
    const ldScript = doc.querySelector('script[type="application/ld+json"]');
    const jsonLd = JSON.parse(ldScript.textContent);
    const faqNode = jsonLd["@graph"].find((node) => node["@type"] === "FAQPage");
    assert.ok(faqNode && Array.isArray(faqNode.mainEntity));

    const triggers = Array.from(doc.querySelectorAll("[data-faq-trigger]"));
    const panels = Array.from(doc.querySelectorAll("[data-faq-panel]"));

    assert.equal(faqNode.mainEntity.length, triggers.length);
    assert.equal(faqNode.mainEntity.length, panels.length);

    triggers.forEach((trigger, i) => {
      const htmlQuestion = trigger.querySelector("span").textContent.trim();
      const htmlAnswer = panels[i].textContent.trim();
      const schemaItem = faqNode.mainEntity[i];

      assert.equal(schemaItem["@type"], "Question");
      assert.equal(schemaItem.name, htmlQuestion);
      assert.equal(schemaItem.acceptedAnswer["@type"], "Answer");
      assert.equal(schemaItem.acceptedAnswer.text, htmlAnswer);
    });
  });

  it("todas as imagens têm width, height, alt descritivo, e loading='lazy' fora do Hero", () => {
    const heroSection = doc.getElementById("inicio");
    const images = Array.from(doc.querySelectorAll("img"));
    assert.ok(images.length >= 1);

    images.forEach((img) => {
      const width = Number(img.getAttribute("width"));
      const height = Number(img.getAttribute("height"));
      const alt = (img.getAttribute("alt") || "").trim();

      assert.ok(width > 0, "Imagem deve ter width numérico positivo");
      assert.ok(height > 0, "Imagem deve ter height numérico positivo");
      assert.ok(alt.length >= 10, "Imagem deve ter alt descritivo");

      if (heroSection.contains(img)) {
        assert.equal(img.getAttribute("fetchpriority"), "high");
        assert.notEqual(img.getAttribute("loading"), "lazy");
      } else {
        assert.equal(img.getAttribute("loading"), "lazy");
      }
    });
  });

  it("robots.txt e sitemap.xml existem na raiz e referenciam https://definir-dominio.com.br/", () => {
    const robotsPath = path.join(rootDir, "robots.txt");
    const sitemapPath = path.join(rootDir, "sitemap.xml");

    assert.ok(fs.existsSync(robotsPath), "robots.txt deve existir");
    assert.ok(fs.existsSync(sitemapPath), "sitemap.xml deve existir");

    const robots = fs.readFileSync(robotsPath, "utf8");
    assert.match(robots, /^User-agent:\s*\*/m);
    assert.match(robots, /^Allow:\s*\//m);
    assert.match(robots, /^Sitemap:\s*https:\/\/definir-dominio\.com\.br\/sitemap\.xml/m);

    const sitemap = fs.readFileSync(sitemapPath, "utf8");
    assert.match(sitemap, /<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.match(sitemap, /xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/);
    assert.match(sitemap, /<loc>https:\/\/definir-dominio\.com\.br\/<\/loc>/);
  });
});
