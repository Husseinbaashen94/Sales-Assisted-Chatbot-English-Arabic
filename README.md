# Arabic AI Sales Chatbot — مساعد المبيعات الذكي

[![CI](https://github.com/Husseinbaashen94/Sales-Assisted-Chatbot-English-Arabic/actions/workflows/ci.yml/badge.svg)](https://github.com/Husseinbaashen94/Sales-Assisted-Chatbot-English-Arabic/actions/workflows/ci.yml)

A customer-facing sales assistant for an online store, powered by the AI provider of your choice (Claude, GPT, Gemini, and others). It chats with shoppers in Arabic (matching their dialect) or English, recommends products from your catalog, answers questions about delivery, returns and payment, collects leads, and hands customers to a person when needed.

> [!IMPORTANT]
> **This project requires an API key from an AI provider.** Use any supported provider: Anthropic (Claude), OpenAI, Google Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI, any OpenAI-compatible API, or a local model through Ollama. The account behind the key needs credit, and the provider bills you for usage. Without a key the app only runs a limited, rule-based demo (see [Demo mode](#demo-mode-no-api-key)). It is not the AI assistant.

![A customer chatting with Sara: greeting, a headphone search with product cards, product details, payment options, a handoff to a person, then the same chat in English](docs/demo.gif)

<sub>This recording shows demo mode, without an AI key. With a key, Sara understands free-form questions, compares products, follows the conversation, and saves leads. A sharper video is in [`docs/demo.webm`](docs/demo.webm).</sub>

## بالعربي

مساعد مبيعات ذكي لمتجرك الإلكتروني، يتكلم مع العملاء بالعربي (وبلهجتهم) أو بالإنجليزي، يرشح المنتجات من كتالوجك، يجاوب عن التوصيل والدفع والضمان، يسجل بيانات العملاء المهتمين، ويحولهم لموظف المبيعات عند الحاجة.

**المشروع يحتاج مفتاح API من مزود ذكاء اصطناعي** تختاره أنت: Anthropic (Claude) أو OpenAI أو Google Gemini أو OpenRouter أو Groq أو DeepSeek أو Mistral أو xAI، أو أي خدمة متوافقة مع OpenAI، أو نموذج محلي عبر Ollama. لازم يكون في الحساب رصيد، والتكلفة حسب الاستخدام. بدون المفتاح يشتغل وضع تجريبي محدود بردود جاهزة فقط.

## Requirements

| What | Why |
|---|---|
| **An API key from an AI provider** (required) | The assistant's replies come from an AI model. See [Supported AI providers](#supported-ai-providers). |
| **Credit on that provider account** (required) | Most providers reject requests from accounts with no credit or quota. You pay the provider per message; check their pricing page for current rates. |
| **A model name** (required, except for Anthropic) | Which of the provider's models answers customers, set in `AI_MODEL`. |
| Node.js 20.9 or newer | Next.js 16 runtime. |
| An admin password you choose | Protects the `/admin` leads page (`ADMIN_TOKEN`). |

## Supported AI providers

| Provider | `AI_PROVIDER` | Where to get a key | Notes |
|---|---|---|---|
| Anthropic (Claude) | `anthropic` | [platform.claude.com](https://platform.claude.com) → API Keys | `AI_MODEL` optional; defaults to `claude-opus-5-5`. Uses prompt caching. |
| OpenAI (GPT) | `openai` | [platform.openai.com](https://platform.openai.com/api-keys) | |
| Google Gemini | `gemini` | [aistudio.google.com](https://aistudio.google.com/apikey) | Through Gemini's OpenAI-compatible endpoint. |
| OpenRouter | `openrouter` | [openrouter.ai](https://openrouter.ai/keys) | One key for models from many providers. |
| Groq | `groq` | [console.groq.com](https://console.groq.com/keys) | |
| DeepSeek | `deepseek` | [platform.deepseek.com](https://platform.deepseek.com/api_keys) | |
| Mistral | `mistral` | [console.mistral.ai](https://console.mistral.ai/api-keys) | |
| xAI (Grok) | `xai` | [console.x.ai](https://console.x.ai) | |
| Ollama (local, free) | `ollama` | No key needed | Runs a model on your own machine at `http://localhost:11434`. |
| Any OpenAI-compatible API | `custom` | Your provider | Also set `AI_BASE_URL` to its `/v1` URL. |

**Choose a model that supports tool calling** (also called function calling). The assistant uses tools to search your catalog, save leads, and hand customers to a person; a model without tool support can chat but can't do those things. For Arabic customers, test a few models: Arabic quality varies a lot between models.

## Setup

1. **Install**

   ```bash
   npm install
   ```

2. **Get an API key** from your AI provider (see the table above) and make sure the account has credit.

3. **Add your key.** Copy the template and fill it in:

   ```bash
   cp .env.example .env.local
   ```

   ```bash
   # .env.local, for example with OpenAI
   AI_PROVIDER=openai
   AI_API_KEY=sk-...                      # required
   AI_MODEL=your-chosen-model             # required (except Anthropic)
   ADMIN_TOKEN=a-long-random-password     # required for /admin
   ```

   ```bash
   # or with Anthropic (Claude): AI_MODEL is optional
   AI_PROVIDER=anthropic
   AI_API_KEY=sk-ant-...
   ```

   ```bash
   # or any OpenAI-compatible API
   AI_PROVIDER=custom
   AI_BASE_URL=https://your-endpoint.example.com/v1
   AI_API_KEY=...
   AI_MODEL=...
   ```

   If you leave `AI_PROVIDER` empty, it's guessed from the key's prefix. Each provider's own variable also works instead of `AI_API_KEY` (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, and so on). Put secrets only in `.env.local`: it's ignored by git, while `.env.example` is committed and should stay empty.

4. **Run it**

   ```bash
   npm run dev     # http://localhost:3000
   ```

   Send a message. If something is wrong (no key, a rejected key, no credit, an unknown model, or a typo in `AI_PROVIDER`), customers see "the assistant isn't set up", and the server log says exactly what to fix.

| Page | Purpose |
|---|---|
| `/` | Full-page chat |
| `/widget` | Chat without page chrome, loaded inside the embed |
| `/demo.html` | A sample store page with the floating chat button |
| `/admin` | Leads (enter your `ADMIN_TOKEN`) |

## What customers get

- A chat that opens in Arabic, right-to-left, with an English toggle.
- Product recommendations shown as cards with price, sale price and stock status. Tapping a card asks about that product.
- Answers about shipping, returns, warranty, payment and hours, taken from your store policies.
- Lead capture: when a customer wants to buy or wants a callback, the assistant asks for their name and phone number and saves them for your sales team. Numbers typed in Arabic digits (٠٥٥…) are accepted.
- Handoff to a person, with WhatsApp and call buttons, for complaints, bulk orders, custom quotes, or anything the assistant can't answer.

## What you get

- `/admin`: a table of leads and handoff requests, protected by `ADMIN_TOKEN`.
- A one-line embed for any website.
- Two JSON files to edit for your store: `data/business.json` and `data/products.json`.

## Demo mode (no API key)

Without an AI provider key, the chat falls back to a rule-based demo so you can see the interface. **It is not AI.** It matches keywords against your store data:

| Works in demo mode | Needs an AI provider key |
|---|---|
| Greetings and "how are you", in Arabic or English | Free-form questions in any wording |
| Product search by type and budget ("لابتوب تحت 3000", "headphones") | Recommendations based on the customer's needs |
| Product details when a card is tapped | Comparing products, follow-up questions |
| Delivery, payment, warranty and hours | Questions your policies don't spell out word for word |
| WhatsApp and call buttons when someone asks for a person | Saving leads for your sales team |

The chat footer says «وضع تجريبي» / "Demo mode" whenever it's on.

**In production, set `DEMO_MODE=0`.** Then a missing or expired key shows customers a "not set up, contact us on WhatsApp" message instead of canned demo replies.

## Embed on your website

```html
<script src="https://YOUR-CHAT-DOMAIN/embed.js" defer></script>
<!-- options: data-position="right" data-color="#1b2340" -->
```

This adds a floating chat button. Clicking it opens the chat in an iframe.

## Make it yours

**`data/business.json`** holds your store name, the assistant's name, policies, contact numbers and the sales rules the assistant follows. Every field is given to the AI model in its instructions (the system prompt). Two fields are only for the page: `shortName` is the large word on the store panel, and `highlights` are the delivery, payment, warranty and hours lines under it (in Arabic and English). Keep them in step with `policies`.

**`data/products.json`** is your catalog. Each product has Arabic and English names and descriptions, a price, an optional `salePrice`, `stock`, and `tags`. Tags help search, so add the words customers actually type, in both languages and in dialect (for example `جوال`, `موبايل`, `phone`). The file is checked when the server starts, so a typo fails at startup instead of mid-chat.

To connect a real inventory system, replace `searchProducts` and `getProduct` in `src/lib/catalog.ts` with calls to your API or database. Nothing else needs to change.

## Configuration

All settings go in `.env.local`.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `AI_API_KEY` | **Yes** (not for Ollama) | none | Your AI provider's API key. The assistant doesn't work without it. |
| `AI_PROVIDER` | No | guessed from the key | `anthropic`, `openai`, `gemini`, `openrouter`, `groq`, `deepseek`, `mistral`, `xai`, `ollama` or `custom`. |
| `AI_MODEL` | **Yes** (except Anthropic) | `claude-opus-5-5` for Anthropic | The model that answers customers. It must support tool calling. |
| `AI_BASE_URL` | Only for `custom` | the provider's URL | An OpenAI-compatible `/v1` URL. |
| `ADMIN_TOKEN` | Yes, for `/admin` | none | Password for the leads page. Use a long random string. |
| `CHAT_RATE_LIMIT_PER_MIN` | No | `20` | Messages per minute per visitor IP. |
| `DATA_DIR` | No | `./.data` | Where `leads.json` is stored. |
| `DEMO_MODE` | No | on when no key | `1` forces demo mode, `0` turns it off. Set `0` in production. |

## How it works

```
Browser (Chat.tsx) ──POST /api/chat──▶ route.ts ──▶ Anthropic:          runChat()           (src/lib/agent.ts)
        ▲                                     └──▶ everyone else:      runChatCompatible() (src/lib/ai/openaiCompatible.ts)
        │                                               │  streams the model's reply
        └──── NDJSON events: text / status / ◀──────────┤  runs tools when the model calls them:
              products / lead_saved / handoff            │   search_products, get_product_details,
                                                         │   save_lead, request_human
```

- **Providers.** Anthropic goes through the official Anthropic SDK, with streaming, prompt caching, and server-side fallback if a message is declined. Every other provider goes through the OpenAI Chat Completions format, which they all accept. Both paths use the same instructions, tools and events, so the chat behaves the same whichever provider you choose. Provider settings live in `src/lib/ai/config.ts`.
- **Grounding.** The instructions tell the model to look up every product, price and stock level with `search_products` before mentioning them, so it doesn't invent prices.
- **Arabic search.** Text is normalized (أ/إ/آ, ى/ي, ة/ه, diacritics) and lightly stemmed (ال, ات), so "السماعات" matches "سماعة".
- **History.** The conversation is kept in the customer's browser (`localStorage`). Each chat has a session id, so leads from the same chat update one record instead of piling up.
- **Guardrails.** Request bodies and tool inputs are validated, each IP is rate limited, and the admin token is compared in constant time. Customers never see provider error details; those go to the server log.

## Production notes

- **API key.** Set `AI_PROVIDER`, `AI_API_KEY` and `AI_MODEL` in your host's environment settings, never in a committed file. Keep credit on the provider account (many providers offer automatic top-up), so the assistant doesn't stop when credit runs out. Set `DEMO_MODE=0`.
- **Lead storage** is a JSON file at `.data/leads.json` (or `DATA_DIR`). This works on a single server or VM, such as Docker, Railway, Render or a VPS with a persistent disk. On serverless hosts like Vercel the disk isn't persistent, so swap `src/lib/leads.ts` for a database (Postgres, Supabase, etc.); its two functions are the whole interface.
- **Rate limiting** runs in memory, per instance. If you run several instances, back it with Redis.
- Consider sending new leads to your CRM, or to WhatsApp or email, from `upsertLead`.

## Development

```bash
npm test             # vitest: search, tools, lead store, both AI connectors (providers mocked), demo mode
npm run typecheck
npm run lint
npm run build
npm run chat:test    # talks to the running app as real customers would (uses your AI key and credit)
```

### Recording the demo

The GIF at the top is recorded by a script that chats with the app in a real browser.

```bash
npm run build
PORT=3100 npm start        # in another terminal
npm run record:demo        # writes docs/demo.gif and docs/demo.webm
```

It records a production build so the dev-mode badge doesn't appear. Without an AI key it records demo mode; with one it records the real assistant. To show the WebM as a video player on GitHub, edit the README on github.com and drag `docs/demo.webm` into the editor.

## License

MIT. See [LICENSE](LICENSE).
