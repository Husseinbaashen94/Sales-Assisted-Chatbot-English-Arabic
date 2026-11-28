# Arabic AI Sales Chatbot — مساعد المبيعات الذكي

A customer-facing sales assistant for an online store, built on Claude. It chats with shoppers in Arabic (matching their dialect) or English, recommends products from your catalog, answers questions about delivery, returns and payment, collects leads, and hands customers to a human when needed.

![A customer chatting with Sara: greeting, a headphone search with product cards, product details, payment options, a handoff to a person, then the same chat in English](docs/demo.gif)

<sub>Recorded in demo mode (no API key). A sharper video is in [`docs/demo.webm`](docs/demo.webm). Re-record with `npm run record:demo`; see [Recording the demo](#recording-the-demo).</sub>

## What customers get

- A chat that opens in Arabic, right-to-left, with an English toggle.
- Product recommendations shown as cards with price, sale price and stock status. Tapping a card asks about that product.
- Answers about shipping, returns, warranty, payment and hours, taken from your store policies.
- Lead capture: when a customer wants to buy or wants a callback, the bot asks for their name and phone number and saves them for your sales team.
- Handoff to a person, with WhatsApp and call buttons, for complaints, bulk orders, custom quotes, or anything the bot can't answer.

## Try it without an API key (demo mode)

If `ANTHROPIC_API_KEY` is empty, the chat runs in demo mode: Sara answers from the store data with simple rules instead of Claude. She replies to greetings and "how are you" in Arabic or English, searches products by type and budget ("لابتوب تحت 3000", "headphones"), answers delivery, payment, warranty and hours questions, and shows the WhatsApp and call buttons when someone asks for a person. The page footer says it's demo mode.

Demo mode doesn't understand open questions, comparisons, or follow-ups, and doesn't save leads. Add an API key for the real assistant. Set `DEMO_MODE=0` in production so a missing key shows the setup error instead of demo replies.

## What you get

- `/admin`: a table of leads and handoff requests, protected by `ADMIN_TOKEN`.
- A one-line embed for any website.
- Two JSON files to edit for your store: `data/business.json` and `data/products.json`.

## Quick start

```bash
npm install
cp .env.example .env.local    # then fill in ANTHROPIC_API_KEY and ADMIN_TOKEN
npm run dev                   # http://localhost:3000
```

| Page | Purpose |
|---|---|
| `/` | Full-page chat |
| `/widget` | Chat without page chrome, loaded inside the embed |
| `/demo.html` | A sample store page with the floating chat button |
| `/admin` | Leads (enter your `ADMIN_TOKEN`) |

## Embed on your website

```html
<script src="https://YOUR-CHAT-DOMAIN/embed.js" defer></script>
<!-- options: data-position="right" data-color="#1b2340" -->
```

This adds a floating chat button. Clicking it opens the chat in an iframe.

## Make it yours

**`data/business.json`** holds your store name, the assistant's name, policies, contact numbers and the sales rules the bot follows. Every field is shown to the model in its system prompt. Two fields are only for the page: `shortName` is the large word on the store panel, and `highlights` are the delivery, payment, warranty and hours lines under it (in Arabic and English). Keep them in step with `policies`.

**`data/products.json`** is your catalog. Each product has Arabic and English names and descriptions, a price, an optional `salePrice`, `stock`, and `tags`. Tags help search, so add the words customers actually type, in both languages and in dialect (for example `جوال`, `موبايل`, `phone`). The file is checked when the server starts, so a typo fails at startup instead of mid-chat.

To connect a real inventory system, replace `searchProducts` and `getProduct` in `src/lib/catalog.ts` with calls to your API or database. Nothing else needs to change.

## How it works

```
Browser (Chat.tsx) ──POST /api/chat──▶ route.ts ──▶ runChat() (src/lib/agent.ts)
        ▲                                               │  streams Claude's reply
        └──── NDJSON events: text / status / ◀──────────┤  runs tools when Claude calls them:
              products / lead_saved / handoff            │   search_products, get_product_details,
                                                         │   save_lead, request_human
```

- **Model.** `claude-opus-5-5` through the Anthropic Messages API, with streaming and effort set to `low` for quick replies. If Claude declines a message, server-side fallback (`fallbacks: "default"`) retries it on another model. Set `CLAUDE_MODEL` to use a different model.
- **Grounding.** The system prompt tells the bot to look up every product, price and stock level with `search_products` before it mentions them, so it doesn't invent prices.
- **Arabic search.** Text is normalized (أ/إ/آ, ى/ي, ة/ه, diacritics) and lightly stemmed (ال, ات), so "السماعات" matches "سماعة".
- **Cost.** The system prompt and tool list never change between requests, so they are served from the prompt cache.
- **History.** The conversation is kept in the customer's browser (`localStorage`). Each chat has a session id, so leads from the same chat update one record instead of piling up.
- **Guardrails.** Request bodies are validated. Each IP is limited to 20 messages a minute (`CHAT_RATE_LIMIT_PER_MIN`). The admin token is compared in constant time.

## Production notes

- **Lead storage** is a JSON file at `.data/leads.json` (or `DATA_DIR`). This works on a single server or VM, such as Docker, Railway, Render or a VPS with a persistent disk. On serverless hosts like Vercel the disk isn't persistent, so swap `src/lib/leads.ts` for a database (Postgres, Supabase, etc.); its two functions are the whole interface.
- **Rate limiting** runs in memory, per instance. If you run several instances, back it with Redis.
- Consider sending new leads to your CRM, or to WhatsApp or email, from `upsertLead`.

## Recording the demo

The GIF at the top is recorded by a script that chats with the app in a real browser.

```bash
npm run build
PORT=3100 npm start        # in another terminal
npm run record:demo        # writes docs/demo.gif and docs/demo.webm
```

It records a production build so the dev-mode badge doesn't appear. Without an API key it records demo mode; with one it records the real assistant. To show the WebM as a video player on GitHub instead of the GIF, edit the README on github.com and drag `docs/demo.webm` into the editor; GitHub uploads it and inserts a player link.

## Development

```bash
npm test           # vitest: catalog search, tools, lead store, agent loop (Claude is mocked)
npm run typecheck
npm run lint
npm run build
```
