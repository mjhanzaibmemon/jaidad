# Jaidad OS — Real Estate CRM + ERP (MVP)

Pakistan ke estate agents, agencies, builders aur housing societies ke liye. Web app jo mobile par bhi chalti hai (PWA — phone par "Add to Home screen").

## Chalane ka tareeqa (local)

```powershell
cd jaidad
npm install
npm run db:dev     # local PostgreSQL (Prisma ka bundled server) background mein
npm run setup      # migrations + demo data
npm run dev        # http://localhost:3000
```

Demo login (sirf jab `.env` mein `DEMO_MODE="1"`): `owner@demo.pk` / `demo1234` (aur `manager@`, `bilal@`, `ayesha@`, `hamza@`, `star@demo.pk`).

Demo data dobara: `npm run db:reset`. Live server par deploy: **[DEPLOY.md](DEPLOY.md)**.

## MVP mein kya hai

| Module | Features |
|---|---|
| Leads | Har source (Zameen, Graana, OLX, Facebook, Instagram, website, walk-in), duplicate number detection, round-robin assignment, follow-up list, hot/warm/cold, overseas fields (country, time zone), CSV import, activity timeline |
| Pipeline | Kanban: New → Contacted → Visit → Negotiation → Token → Won/Lost |
| Webhook | `POST /api/webhooks/leads` + API key — portal/Facebook/website leads seconds mein; message se requirement (area, marla, budget) apne aap nikalti hai |
| Inventory | Plot/house/flat/shop/file/farmhouse; marla/kanal/sqft/sqyd; corner/park-facing; file status; owner details (private); photos |
| Inventory lock | Unit ko 2 ghante se 7 din tak hold; waqt khatam par khud release; token par khud lock — double-selling band |
| Projects | Society → blocks → bulk plots/files; legal status register (Approved/Pending/Illegal + source link) — illegal scheme ki har property par warning |
| Matching | Lead ke liye matching properties (apni + marketplace), property ke liye matching leads, ek click WhatsApp |
| Search | Roman Urdu / English natural-language: "DHA phase 6 mein 10 marla plot 3 crore se kam", "bahria town ghar kiraye pe 80 hazar tak" |
| Deals | Token → Bayana → Docs → NDC → Transfer → Complete; installment plan generator (down payment, monthly/quarterly, possession/balloting payment); commission split (agent, co-broker, agency) |
| Collections | Due/overdue list, aging buckets, WhatsApp reminders, PDC/cheque register (cheque cleared hone par hi balance mein count) |
| Documents | Print-ready bayana receipt, agreement to sell, account statement |
| Buyer portal | Har deal ka secret link (bina login): buyer statement, qistein, receipts dekhe; Raast/IBFT/JazzCash/Easypaisa ki details copy kare; transaction ID + screenshot submit kare → agency Collections mein approve/reject kare → raqam khud qist mein lag jati hai. Link reset/band ho sakta hai. Demo: http://localhost:3000/portal/demo-fatima-portal |
| Tax | 236C/236K date-effective engine (FY2025-26 aur 1 Jul 2026 se), filer/non-filer slabs, Punjab stamp duty, PLRA fee, CGT — ⚠ rates verify karni hain |
| Marketplace | Dealer-to-dealer co-broke: shared listings, commission split, request/accept (owner number kabhi share nahi) |
| Team | Owner/Manager/Agent roles; agent deactivate karne par us ki open leads manager ko wapas |
| Data | Number masking for agents, full CSV export (leads, inventory, payments), audit log |
| UI | Urdu/English toggle (RTL), mobile bottom nav, PWA |

## Tech

Next.js 15 (App Router, server actions) · TypeScript · Tailwind v4 · Prisma 6 · SQLite (dev) → production mein `prisma/schema.prisma` ka provider `postgresql` kar dein · JWT cookie sessions · Anthropic SDK (optional AI).

Multi-tenant: har record `agencyId` ke saath; har query session ki agency tak mehdood.


## ERP modules (Phase 3)

| Module | Kya hai |
|---|---|
| Accounts | Double-entry ledger, default chart of accounts, khud posting (payments developer ke liye customer advance, deal complete par commission/sale, kharche, rent, maintenance, transfer fee, construction, payroll), manual journal, P&L, Balance Sheet, Trial Balance, account ledger, journal CSV export |
| Society | Transfer workflow (application → fee → NDC jo dues hone par block hota hai → biometric/PSID → transfer), balloting (auditable seed, print), har project ka maintenance rate aur mahana bills |
| Rentals | Leases, saalana escalation, har mahine ka invoice, deposit, agency-managed rent aur landlord payout, tenant police registration record, kiraya reminder |
| Construction | Budget heads (BOQ), purchase orders (approve → GRN → paid), thekedar ke running bills (retention, advance recovery), mobilization advance, budget vs actual |
| HR & payroll | Staff, rozana attendance, payroll (absent deduction + agent commission + tax), post & pay |
| Compliance | KYC/CDD form, risk score (PEP, high-risk country, cash, third-party payer), verify, STR/CTR log, CSV export (goAML par manual filing) |
| Production basics | Login rate limit, password change, security headers, `/api/cron/daily` (holds release, installment reminders, maintenance bills, rent invoices) |

Daily jobs ke liye roz ek dafa chalayein:

```
curl -H "Authorization: Bearer <CRON_SECRET>" https://your-app/api/cron/daily
```


## AI documents, proposals & automation

| Feature | Kya hai |
|---|---|
| AI document processing | Lead par PDF / Word / TXT upload → text extraction (unpdf, mammoth) → AI structured extraction (fields + confidence + source quote), summary, missing details, red flags (e.g. CNIC mismatch) → lead ke khali fields bharte hain. Scans/photos ko "OCR chahiye" mark karta hai. Files `uploads/` mein (auth ke saath download) |
| Proposal generator | 4 templates (sale, rent, investment, installment plan). AI sirf narrative likhta hai; qeemat, tax estimate, payment plan, process aur terms data se. Edit → approve → WhatsApp/email → client ka secret link (`/p/<token>`) par view tracking aur Accept / Sawal / Decline |
| Follow-up sequences | Din ke hisaab se WhatsApp / email / task steps, `{{first}} {{area}} {{budget}}` variables, nayi lead par auto-start, reply / won / lost par khud stop |
| Workflow engine | `src/lib/workflows.ts`: events (`lead.created`, `message.received`, `document.processed`, `proposal.viewed/accepted/declined`, `deal.completed`) aur pluggable workflows (`src/lib/workflows-builtin.ts`), har run ka log, per-agency on/off (Automations page) |
| Tasks & calendar | Lead aur dashboard par tasks; site visit schedule → task + email calendar invite (.ics) + Google Calendar link |
| Email | Har agency ka apna SMTP (Gmail app password / Outlook), password encrypted; bina SMTP ke demo mode |

Naya workflow (e.g. invoice generation, client onboarding) jorna:

```ts
registerWorkflow({ key: "invoice-on-deal", name: "Deal → invoice", description: "...", on: ["deal.completed"], async run({ agencyId, entityId }) { /* ... */ } });
```

Smoke test (asal AI key ke saath): `npx tsx --env-file=.env scripts/smoke-ai-workflows.ts`

## Aage ka roadmap (research report ke mutabiq)

**Phase 2**
- Official WhatsApp Cloud API: shared team inbox, auto installment reminders, AI responder jo Roman Urdu mein lead ko foran jawab de (credits ke saath)
- Facebook Lead Ads / Zameen email-lead parser direct integration
- Dealer partner app
- Balloting engine, cancellation/refund/swap/merge, possession letters
- Rentals: lease, rent roll, tenant police registration record
- KYC/CDD + goAML export (FBR DNFBP), document OCR (CNIC/fard)
- Interactive society map, file rate trends, AI copilot reports
- Online checkout (PayFast/Safepay/JazzCash merchant) taake buyer card/wallet se seedha pay kare aur proof ki zaroorat na rahe
- Subscription billing (PayFast/Safepay + JazzCash/Easypaisa invoices)

**Phase 3 (full ERP)**
- Double-entry accounting (GL, AP/AR, bank reconciliation), project P&L
- Construction: BOQ, procurement (PR→PO→GRN), site inventory, subcontractor IPC bills
- Investor/JV/landowner accounts, HR/payroll, Urdu AI voice agent, native mobile apps

## Zaroori notes

- Tax/fee rates (`src/lib/tax.ts`) secondary sources se hain — har rule par `verify: true` hai. Live istemal se pehle FBR Finance Act / rate card aur provincial Board of Revenue se tasdeeq karein.
- Agreement/receipt templates hain, qanooni dastawez nahi — wakeel se review karwayein.
- Number masking abhi screen-level hai (list/export); call/WhatsApp button par number zaroor istemal hota hai. Poori masking ke liye Phase 2 mein call-bridge/WhatsApp API chahiye.

## License

Copyright (c) 2026 Muhammad Jahanzeb Memon. All rights reserved.

This code is **source-available, not open source**: you may read it, but you may not use, host, copy, modify, sell or redistribute it without written permission. See [LICENSE](LICENSE).
