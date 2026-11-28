# Arabic AI Sales Chatbot — مساعد المبيعات الذكي

A customer-facing sales assistant for an online store, powered by Claude. It chats with shoppers in Arabic (matching their dialect) or English, recommends products from your catalog, answers questions about delivery, returns and payment, collects leads, and hands customers to a person when needed.

> [!IMPORTANT]
> **This project requires an AI API key.** The assistant runs on Claude, so you need an [Anthropic API key](https://platform.claude.com) with credit on the account. Usage is billed by Anthropic per message. Without a key the app only runs a limited, rule-based demo (see [Demo mode](#demo-mode-no-api-key)). It is not the AI assistant.

![A customer chatting with Sara: greeting, a headphone search with product cards, product details, payment options, a handoff to a person, then the same chat in English](docs/demo.gif)

<sub>This recording shows demo mode, without an API key. With a key, Sara understands free-form questions, compares products, follows the conversation, and saves leads. A sharper video is in [`docs/demo.webm`](docs/demo.webm).</sub>

## بالعربي

مساعد مبيعات ذكي لمتجرك الإلكتروني، يتكلم مع العملاء بالعربي (وبلهجتهم) أو بالإنجليزي، يرشح المنتجات من كتالوجك، يجاوب عن التوصيل والدفع والضمان، يسجل بيانات العملاء المهتمين، ويحولهم لموظف المبيعات عند الحاجة.

**المشروع يحتاج مفتاح API للذكاء الاصطناعي** من [Anthropic](https://platform.claude.com) مع رصيد في الحساب، والتكلفة حسب الاستخدام. بدون المفتاح يشتغل وضع تجريبي محدود بردود جاهزة فقط.

## Requirements

| What | Why |
|---|---|
| **Anthropic API key** (required) | The assistant's replies come from Claude. Get one at [platform.claude.com](https://platform.claude.com) under **API Keys**. |
| **Credit on the Anthropic account** (required) | A key on an account with no credit is rejected. Add credit under **Plans & Billing**. You pay Anthropic per message; see their pricing page for current rates. |
| Node.js 20.9 or newer | Next.js 16 runtime. |
| An admin password you choose | Protects the `/admin` leads page (`ADMIN_TOKEN`). |

## Setup

1. **Install**

   ```bash
   npm install
   ```

2. **Create an API key.** Sign in at [platform.claude.com](https://platform.claude.com), open **API Keys**, and create a key. Add credit under **Plans & Billing**; a few dollars is enough to try it.

3. **Add your key.** Copy the template and fill it in:

   ```bash
   cp .env.example .env.local
   ```

   ```bash
   # .env.local
   ANTHROPIC_API_KEY=sk-ant-...           # required
   ADMIN_TOKEN=a-long-random-password     # required for /admin
   ```

   Put secrets only in `.env.local`. It's ignored by git, while `.env.example` is committed and should stay empty.

4. **Run it**

   ```bash
   npm run dev     # http://localhost:3000
   ```

   Send a message. If the key is missing, wrong, or the account has no credit, the chat says the assistant isn't set up, and the server log tells you which of the three it is.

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

Without an API key, the chat falls back to a rule-based demo so you can see the interface. **It is not AI.** It matches keywords against your store data:

| Works in demo mode | Needs the API key |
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

**`data/business.json`** holds your store name, the assistant's name, policies, contact numbers and the sales rules the assistant follows. Every field is shown to the model in its system prompt. Two fields are only for the page: `shortName` is the large word on the store panel, and `highlights` are the delivery, payment, warranty and hours lines under it (in Arabic and English). Keep them in step with `policies`.

**`data/products.json`** is your catalog. Each product has Arabic and English names and descriptions, a price, an optional `salePrice`, `stock`, and `tags`. Tags help search, so add the words customers actually type, in both languages and in dialect (for example `جوال`, `موبايل`, `phone`). The file is checked when the server starts, so a typo fails at startup instead of mid-chat.

To connect a real inventory system, replace `searchProducts` and `getProduct` in `src/lib/catalog.ts` with calls to your API or database. Nothing else needs to change.

## Configuration

All settings go in `.env.local`.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | **Yes** | none | Your Anthropic API key. The assistant doesn't work without it. |
| `ADMIN_TOKEN` | Yes, for `/admin` | none | Password for the leads page. Use a long random string. |
| `CLAUDE_MODEL` | No | `claude-opus-5-5` | Which Claude model to use. |
| `CHAT_RATE_LIMIT_PER_MIN` | No | `20` | Messages per minute per visitor IP. |
| `DATA_DIR` | No | `./.data` | Where `leads.json` is stored. |
| `DEMO_MODE` | No | on when no key | `1` forces demo mode, `0` turns it off. Set `0` in production. |

## How it works

```
Browser (Chat.tsx) ──POST /api/chat──▶ route.ts ──▶ runChat() (src/lib/agent.ts)
        ▲                                               │  streams Claude's reply
        └──── NDJSON events: text / status / ◀──────────┤  runs tools when Claude calls them:
              products / lead_saved / handoff            │   search_products, get_product_details,
                                                         │   save_lead, request_human
```

- **Model.** `claude-opus-5-5` through the Anthropic Messages API, with streaming and effort set to `low` for quick replies. If Claude declines a message, server-side fallback (`fallbacks: "default"`) retries it on another model.
- **Grounding.** The system prompt tells the assistant to look up every product, price and stock level with `search_products` before mentioning them, so it doesn't invent prices.
- **Arabic search.** Text is normalized (أ/إ/آ, ى/ي, ة/ه, diacritics) and lightly stemmed (ال, ات), so "السماعات" matches "سماعة".
- **Cost.** The system prompt and tool list never change between requests, so they are served from the prompt cache, which lowers the cost of every message.
- **History.** The conversation is kept in the customer's browser (`localStorage`). Each chat has a session id, so leads from the same chat update one record instead of piling up.
- **Guardrails.** Request bodies are validated, each IP is rate limited, and the admin token is compared in constant time.

## Production notes

- **API key.** Set `ANTHROPIC_API_KEY` in your host's environment settings, never in a committed file. Keep credit on the account, or turn on auto-reload in Anthropic's billing settings, so the assistant doesn't stop when credit runs out. Set `DEMO_MODE=0`.
- **Lead storage** is a JSON file at `.data/leads.json` (or `DATA_DIR`). This works on a single server or VM, such as Docker, Railway, Render or a VPS with a persistent disk. On serverless hosts like Vercel the disk isn't persistent, so swap `src/lib/leads.ts` for a database (Postgres, Supabase, etc.); its two functions are the whole interface.
- **Rate limiting** runs in memory, per instance. If you run several instances, back it with Redis.
- Consider sending new leads to your CRM, or to WhatsApp or email, from `upsertLead`.

## Development

```bash
npm test             # vitest: search, tools, lead store, agent loop (Claude is mocked), demo mode
npm run typecheck
npm run lint
npm run build
npm run chat:test    # talks to the running app as real customers would (uses the API key and credit)
```

### Recording the demo

The GIF at the top is recorded by a script that chats with the app in a real browser.

```bash
npm run build
PORT=3100 npm start        # in another terminal
npm run record:demo        # writes docs/demo.gif and docs/demo.webm
```

It records a production build so the dev-mode badge doesn't appear. Without an API key it records demo mode; with one it records the real assistant. To show the WebM as a video player on GitHub, edit the README on github.com and drag `docs/demo.webm` into the editor.
