 🛒 Green Basket Grocery – AI Supermarket Ops Agent

An AI-powered Telegram agent that manages an Indian kirana store entirely through natural language. The store owner can manage inventory, billing, customer credit (khata), reporting, and document generation directly from Telegram—without a web dashboard, forms, or fixed command menus.

## Live Telegram Bot

Message the deployed bot at [@GreenBasketOpsBot](https://t.me/GreenBasketOpsBot).

✨ Features

📦 Store Operations

- Receive new stock
- Add new products
- Support packaged and loose products
- Track inventory, cost price, selling price, MRP, GST, and HSN
- Prevent duplicate active products
- Track batches and expiry dates
- Consume batches using FEFO (First Expiry, First Out)

🧾 Billing

- Create bills across multiple Telegram messages
- Edit draft bills and add, update, or remove items
- Preview totals before finalization
- Record Cash, UPI, Card, and Khata payments
- Prevent overselling with atomic stock checks
- Prevent selling below cost or above MRP
- Calculate item-level GST with automatic CGST and SGST split
- Generate sequential invoice numbers
- Produce GST-compliant branded PDF invoices

📒 Khata

- Maintain a durable customer credit ledger
- Check outstanding balances
- Record repayments
- Require explicit confirmation for overpayments
- Store excess payments as customer advances
- Automatically consume advances on future khata bills
- Send scheduled payment reminders

📊 Analytics

- Close the day with total sales and GST collected
- Show Cash, UPI, Card, and Khata breakdowns
- Identify top-selling products
- Report low-stock products
- Calculate 30-day sales velocity and days of stock cover
- Recommend reorder quantities
- Generate PowerPoint analysis decks with real charts
- Automatically send scheduled weekly reports

🤖 AI Agent

- Natural-language Telegram interface
- Model-controlled multi-step tool execution
- Product ambiguity clarification instead of guessing
- Persistent conversation history and owner preferences
- Preferences remembered across `/new`
- English, Hindi, and Tamil support
- Voice-note transcription
- Product and barcode image recognition

🔒 Reliability

- PostgreSQL persistence
- Telegram update idempotency
- Per-chat request serialization
- Serializable database transactions
- Atomic stock mutations
- Single-instance polling protection
- Database retry handling
- Safe user errors and structured diagnostic logging
- Automated safety and behavior tests

💬 Example Messages

```text
50 packets of Maggi came in, cost ₹12, MRP ₹14
Make a bill: 2kg sugar, 1 Aashirvaad Atta, 4 Maggi, UPI
Drop the atta and make it 6 Maggi
What's running out?
Put this bill on Ramesh's khata
Ramesh paid ₹300
Close the day
Send GBG-2026-000001 as PDF
Make this week's sales analysis deck
Always assume UPI unless I say cash

🏗️ Architecture

```text
Telegram / voice / photo
          │
          ▼
   Telegraf transport
          │
          ▼
Gemini + Vercel AI SDK
          │
          ▼
Typed Zod tool schemas
          │
          ▼
Transactional store services
          │
          ▼
 Prisma + PostgreSQL
          │
          ├── PDFKit invoice
          └── PptxGenJS analysis deck
```

The model understands messy owner requests and decides which tools to call. Product facts come from the database, while GST calculations, stock validation, billing, khata rules, concurrency, and persistence are enforced by deterministic backend services—not left to the prompt.

🔄 Agent Control Loop

1. Receive a Telegram text, voice note, or photo.
2. Load recent conversation history and persistent preferences.
3. Let Gemini reason over the request and select typed tools.
4. Validate tool inputs using Zod.
5. Enforce business rules and transact with PostgreSQL.
6. Return the tool result to the model so it can continue reasoning.
7. Send a concise natural-language response or attach a generated PDF/PPTX.

🧠 Why Vercel AI SDK

Vercel AI SDK provides typed tool calling, multi-step execution, and a model-controlled reasoning loop without forcing the store into a node-per-command state machine. Gemini handles language understanding; Telegraf handles Telegram; Prisma and PostgreSQL own durable state; Zod validates every tool input.


🧰 Skills and Tools

| Skill | Responsibilities |
|---|---|
| Inventory | Search/create products, receive stock, query stock, velocity reordering, duplicate prevention, batches and expiry |
| Billing | Durable draft, item edits, GST totals, atomic finalization, payment recording and cancellation |
| Khata | Credit sales, balances, repayments, confirmed advances and ledger history |
| Analytics | Daily close, sales/GST summaries, top products, stock health and scheduled reports |
| Artifacts | Branded GST invoice PDFs and chart-based PPTX decks |
| Language & media | English/Hindi/Tamil, voice transcription and product/barcode photos |

Skill guidance is in [`skills/`](skills/), tool schemas are in [`src/agent/store-server.ts`](src/agent/store-server.ts), and transactional business rules are in [`src/tools/store.ts`](src/tools/store.ts).

🧱 The Nine Hard Parts

1. Grounding:products, prices, stock, HSN, and GST come from PostgreSQL through tools; ambiguity is clarified rather than guessed.
2. Oversell guard:finalization performs an atomic `stock >= requested` update inside a serializable transaction.
3. GST correctness:money is stored as integer paise; each item has its slab, HSN, taxable value, CGST, and SGST with deterministic rounding.
4. Multi-turn bills:drafts persist across messages, support edits, and decrement stock only when finalized.
5. Idempotency:each Telegram update ID is uniquely claimed so redelivery cannot double-bill or double-decrement stock.
6. Concurrency:requests are serialized per chat and business mutations use serializable transactions and atomic predicates.
7. Guardrails:tools reject invalid quantities, overselling, below-cost sales, prices above MRP, missing khata accounts, silent advances, invalid expiries, and duplicate products.
8. Real artifacts:PDFKit creates GST invoices and PptxGenJS creates analysis decks with charts built from live database data.
9. Persistent memory:`/new` changes the conversation session while preferences, inventory, bills, and khata remain in PostgreSQL.

Technology Stack

| Category | Technology |
|---|---|
| Language | TypeScript |
| Runtime | Node.js 20+ |
| Agent framework | Vercel AI SDK |
| LLM | Google Gemini (`gemini-3.1-flash-lite` by default) |
| Telegram | Telegraf |
| Database | PostgreSQL |
| ORM | Prisma |
| Validation | Zod |
| PDF | PDFKit |
| PowerPoint | PptxGenJS |
| Scheduling | node-cron |
| Tests | Vitest |
| Deployment | Railway |

📁 Project Structure

prisma/
├── migrations/          # Database schema migrations
├── schema.prisma        # Durable store data model
└── seed.ts              # Realistic kirana products
skills/
├── artifacts.md
├── billing.md
├── inventory.md
├── khata.md
└── language.md
src/
├── agent/               # Gemini control loop and typed tools
├── bot/                 # Telegram, voice and photo transport
├── documents/           # PDF invoice and PPTX deck generators
├── lib/                 # Money, DB, locks, product and reorder helpers
├── scheduler/           # Weekly deck and khata reminders
├── tools/               # Transactional store business logic
├── config.ts
└── index.ts
tests/                   # Safety, behavior and reliability tests


🚀 Running Locally

Prerequisites

- Node.js 20+
- PostgreSQL
- Telegram bot token from `@BotFather`
- Google Gemini API key

Installation

```bash
git clone https://github.com/Maitrayee-cr/green-basket-ops-agent.git
cd green-basket-grocery
npm install
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Only one process can poll a Telegram token. A `409 Conflict` means another local or Railway instance is already running.

🔐 Environment Variables

Create `.env` from [`.env.example`](.env.example):

```env
GOOGLE_GENERATIVE_AI_API_KEY=your_gemini_key
AI_MODEL=gemini-3.1-flash-lite
TELEGRAM_BOT_TOKEN=your_telegram_bot_token
DATABASE_URL=postgresql://USER:PASSWORD@HOST:PORT/DATABASE
OWNER_TELEGRAM_CHAT_ID=
TZ=Asia/Kolkata
ENABLE_SCHEDULER=true
```

Never commit `.env`. Leave `OWNER_TELEGRAM_CHAT_ID` empty for reviewer access; set it to the owner's chat ID for a private production bot.

🧪 Testing

```bash
npm run build
npm test
```

The automated suite covers money/GST calculations, data-layer invariants, oversell wiring, Telegram idempotency, per-chat serialization, database retries, khata advances, velocity reordering, duplicate prevention, artifact generation, and language behavior.

Generated Documents

- GST-compliant branded PDF invoices
- Weekly sales-analysis PowerPoint decks
- Sales, GST, top-product, stock-health, and velocity charts generated from database data

☁️ Deployment

[`railway.json`](railway.json) instructs Railway to build the project, apply Prisma migrations, and run one bot worker. Configure the environment variables in Railway and do not run the local bot with the same token while the deployment is active.

🌟 Stretch Features Included

- Branded invoice PDFs
- Scheduled weekly analysis decks
- Sales-velocity reorder suggestions
- Expiry and batch tracking with FEFO
- Voice-note orders
- Hindi and Tamil support
- Barcode and product-photo recognition
- Khata payment reminders

📜 License

Developed as a technical assessment for the BigMantra Supermarket Ops Agent take-home assignment.
