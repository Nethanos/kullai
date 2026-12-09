# Comparação de modelos

`npm run ai:compare` roda os mesmos casos em vários modelos, pelo mesmo caminho da produção
(`extractEvent`: prompt, schema e Zod), e mostra acerto, custo por mensagem e tempo.

```sh
npm run ai:compare -- --cases scripts/eval/cases.example.json \
  --models gemini:gemini-3.6-flash,gemini:gemini-3.1-flash-lite,openai:gpt-6-luna@none,anthropic:claude-haiku-5-5@none \
  --transcriber groq:whisper-large-v3-turbo --env /caminho/chaves.env
```

- Cada modelo × caso é uma chamada paga (mais a transcrição de áudio nos modelos que não ouvem).
  `--dry` confere casos e chaves sem chamar nada.
- As chaves vêm do `.env.local` e de `--env` (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`,
  `DEEPINFRA_API_KEY`, `GROQ_API_KEY`, `MISTRAL_API_KEY`).
- Os resultados completos (saída de cada modelo, tokens e custo por chamada) vão para `.eval/`, fora do git.
- Preços da comparação: `scripts/model-prices.ts` (Gemini Flash já com o preço de 2027).

## Formato dos casos

```json
{
  "now": "2026-12-07T13:00:00.000-03:00",
  "cases": [
    {
      "id": "nota-leroy",
      "media": "nota-leroy.jpg",
      "text": "comprei hoje",
      "expect": { "events": [{ "event_type": "expense", "expense": { "total_amount": 412.35, "payee": "~leroy" } }] }
    }
  ]
}
```

- `now`: instante de referência para datas relativas ("sexta", "amanhã").
- `media`: arquivo ao lado do JSON (foto, áudio `.ogg` do WhatsApp, PDF). `mimeType` opcional.
- `expect.events`: só os eventos e campos listados contam. `[]` = nada acionável.
  Números com tolerância de 0,01; texto sem diferença de maiúsculas e acentos; `~trecho` = contém.
- Os tipos de evento precisam bater exatamente (mesma quantidade de cada tipo).

Casos reais (mensagens de grupos, fotos, áudios) têm dados pessoais: guarde-os em `.eval/`
(fora do git), nunca em `scripts/eval/`.
