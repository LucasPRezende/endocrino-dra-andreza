---
name: dual-feature-docs
description: >-
  Use this skill whenever a new feature is proposed, modified, or completed in the project.
  Enforces the project rule of updating both technical documentation and Andreza's user-facing PDF documentation, then visually inspecting the generated PDF.
---

# Documentação Dupla de Features (Técnica + PDF da Andreza)

Toda nova feature no sistema exige atualização nas duas documentações antes de ser considerada concluída.

## Passo 1 — Atualizar a Documentação Técnica
1. Abrir e atualizar `docs/especificacao-sistema-endocrino.md` cobrindo:
   - Escopo (MVP vs. Fases futuras).
   - Regras de negócio e exceções explícitas.
   - Alterações de modelo de dados (tabelas, enums, colunas, FKs e índices).
   - Rotas de tela/API, segurança/LGPD e impacto nas sprints.

## Passo 2 — Atualizar a Documentação para Uso da Andreza (HTML → PDF)
1. Atualizar `docs/apresentacao-sistema-dra-andreza.html` (ou o manual de uso das telas em PDF quando existir) em **linguagem simples, prática e visual**, sem jargão técnico de programação.
2. Preservar a identidade visual da marca (`#512462`, `#F3ECF6`, `#10B981`), as margens A4 (`210mm x 297mm`) e garantir que nenhum card ou texto invada a área de `.page-footer` ou gere páginas em branco extras.

## Passo 3 — Renderizar o PDF no Windows
Executar no PowerShell com Chrome headless (usando diretório de perfil temporário no scratch ou `/tmp` para funcionar no sandbox):
```powershell
$profile = "C:\Users\Lucas\.gemini\antigravity\brain\<conversation-id>\scratch\chrome-profile"
New-Item -ItemType Directory -Force -Path $profile | Out-Null
Start-Process -FilePath "C:\Program Files\Google\Chrome\Application\chrome.exe" -ArgumentList '--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage',"--user-data-dir=`"$profile`"",'--no-pdf-header-footer','--print-to-pdf="c:\Users\Lucas\Documents\Endocrino Andreza\docs\apresentacao-sistema-dra-andreza.pdf"','"file:///c:/Users/Lucas/Documents/Endocrino%20Andreza/docs/apresentacao-sistema-dra-andreza.html"' -Wait -PassThru
```

## Passo 4 — Verificação Obrigatória
1. Inspecionar **todas as páginas** do PDF gerado com `read_file` para confirmar imagens carregadas, ausência de sobreposições no rodapé e quebras limpas.
2. Rodar `npm test` na raiz do repositório para garantir que os testes da landing page continuam passando.
