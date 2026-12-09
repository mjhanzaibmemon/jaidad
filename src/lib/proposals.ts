// Proposal builder. Numbers (prices, taxes, payment plan, terms) are filled deterministically from data;
// the AI only writes the narrative sections, and everything stays editable until a person approves it.
import type { Lead, Property } from "@prisma/client";
import { db } from "./db";
import { aiEnabled, aiProposalSections } from "./ai";
import { calculateTaxes } from "./tax";
import { label, pkr, rs, sizeLabel } from "./format";

export type Section = { key: string; title: string; body: string; ai: boolean; data?: unknown };
export type OptionRow = { title: string; type: string; size: string; location: string; price: string; features: string };

export const TEMPLATES: Record<string, { name: string; purpose: string }> = {
  SALE: { name: "Property purchase proposal", purpose: "buy a property" },
  RENT: { name: "Rental proposal", purpose: "rent a property" },
  INVEST: { name: "Investment brief", purpose: "invest in property / files" },
  PAYMENT_PLAN: { name: "Installment plan offer", purpose: "buy on an installment plan" },
};

export const parseSections = (s: string): Section[] => { try { return JSON.parse(s); } catch { return []; } };

function optionRows(props: Property[]): OptionRow[] {
  return props.map((p) => ({
    title: p.title, type: label(p.type), size: sizeLabel(p.size, p.sizeUnit),
    location: [p.block, p.area, p.city].filter(Boolean).join(", "),
    price: pkr(p.price) + (p.category === "RENT" ? " / month" : ""),
    features: [p.corner && "Corner", p.parkFacing && "Park facing", p.mainBoulevard && "Main boulevard", p.bedrooms && `${p.bedrooms} bed`, p.verified && "Documents verified", p.fileStatus && `File: ${label(p.fileStatus)}`].filter(Boolean).join(" · "),
  }));
}

function pricing(template: string, props: Property[], plan: { downPct: number; count: number; quarterly: boolean }) {
  if (!props.length) return "Prices will be shared once options are shortlisted.";
  if (template === "RENT") {
    return props.map((p) => `• ${p.title}: ${rs(p.price)} per month`).join("\n") +
      "\n\nSecurity deposit, advance rent and yearly increase are agreed with the landlord before signing. Agency commission is usually one month's rent.";
  }
  const lines = props.map((p) => {
    const t = calculateTaxes({ value: p.price, date: new Date(), buyer: "FILER", seller: "FILER", province: "PUNJAB" });
    return `• ${p.title}: ${rs(p.price)} — estimated buyer taxes & fees ${rs(t.buyerTotal)} (filer, Punjab; non-filer rates are much higher)`;
  });
  let out = lines.join("\n");
  if (template === "PAYMENT_PLAN") {
    const p = props[0];
    const down = (p.price * plan.downPct) / 100;
    const each = (p.price - down) / plan.count;
    out += `\n\nInstallment plan for ${p.title}:\n• Down payment (${plan.downPct}%): ${rs(down)}\n• ${plan.count} ${plan.quarterly ? "quarterly" : "monthly"} installments of ${rs(Math.round(each))}\n• Total: ${rs(p.price)}`;
  }
  if (template === "INVEST") out += "\n\nProperty values can go down as well as up. No returns are guaranteed; past price trends are not a promise of future gains.";
  return out + "\n\nTax figures are estimates from published rates and must be confirmed at the time of transfer.";
}

const PROCESS: Record<string, string> = {
  SALE: "1. Site visit and document check (title, NOC, dues)\n2. Token / bayana and receipt\n3. Agreement to sell and payment schedule\n4. Society NDC and dues clearance\n5. Biometric verification and transfer\n6. Possession and handover",
  PAYMENT_PLAN: "1. Booking with down payment\n2. Allotment / booking letter\n3. Installments as per schedule (reminders on WhatsApp)\n4. Balloting / possession as announced by the developer\n5. Transfer on full payment",
  RENT: "1. Viewing\n2. Rent agreement and police registration of tenant\n3. Security deposit and advance rent\n4. Handover with inventory checklist",
  INVEST: "1. Shortlist and verify legal status\n2. Token and agreement\n3. Payment as agreed\n4. Transfer, or holding with periodic market updates",
};

function terms(template: string, validUntil: Date) {
  return [
    `This proposal is valid until ${validUntil.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}, subject to availability.`,
    template === "RENT" ? "Agency commission: one month's rent (unless agreed otherwise in writing)." : "Agency commission: as agreed in writing before token.",
    "All documents are verified before any payment; please never pay to an account not listed by the agency.",
    "Final price, taxes and fees are confirmed in the agreement.",
  ].join("\n");
}

function fallbackNarrative(lead: Lead, props: Property[], agencyName: string, template: string) {
  const first = lead.name.split(" ")[0];
  const req = [
    `• Purpose: ${label(lead.purpose)}${lead.propertyType ? ` — ${label(lead.propertyType)}` : ""}`,
    lead.area ? `• Preferred area: ${lead.area}${lead.city ? `, ${lead.city}` : ""}` : "",
    lead.sizeMax ? `• Size: around ${Math.round(((lead.sizeMin ?? lead.sizeMax) + lead.sizeMax) / 2)} marla` : "",
    lead.budgetMax ? `• Budget: up to ${pkr(lead.budgetMax)}` : "",
    lead.notes ? `• Notes: ${lead.notes}` : "",
  ].filter(Boolean).join("\n");
  return {
    intro: `Dear ${lead.name},\n\nThank you for considering ${agencyName}. Based on our conversation, we have prepared this ${TEMPLATES[template].name.toLowerCase()} for you.`,
    requirement: req || "• Requirement to be confirmed",
    why: props.length ? props.map((p) => `• ${p.title} — ${sizeLabel(p.size, p.sizeUnit)} in ${p.area}${p.corner ? ", corner" : ""}${p.verified ? ", documents verified" : ""}`).join("\n") : "• We will shortlist options as soon as the requirement is confirmed.",
    next: `${first} sahab, aap ko jo option pasand ho us ka visit is hafte arrange kar dete hain. Reply or tap "Accept" below and we will call you to confirm.`,
  };
}

export async function buildSections(agencyId: string, lead: Lead, template: string, props: Property[], validUntil: Date, plan: { downPct: number; count: number; quarterly: boolean }) {
  const agency = await db.agency.findUnique({ where: { id: agencyId }, select: { name: true, aiTone: true } });
  const docs = await db.document.findMany({ where: { leadId: lead.id, status: "DONE" }, select: { name: true, summary: true }, take: 5 });
  const ai = aiEnabled()
    ? await aiProposalSections({
        agencyName: agency?.name ?? "", template: TEMPLATES[template].name, tone: agency?.aiTone,
        lead: { name: lead.name, purpose: lead.purpose, type: lead.propertyType, area: lead.area, city: lead.city, sizeMarla: lead.sizeMax, budget: lead.budgetMax ? pkr(lead.budgetMax) : null, notes: lead.notes, overseas: lead.overseas ? lead.country : null },
        properties: optionRows(props),
        documents: docs.map((d) => `${d.name}: ${d.summary ?? ""}`.slice(0, 600)),
      })
    : null;
  const n = ai ?? fallbackNarrative(lead, props, agency?.name ?? "", template);
  const sections: Section[] = [
    { key: "intro", title: "Introduction", body: n.intro, ai: true },
    { key: "requirement", title: "Your requirement", body: n.requirement, ai: true },
    { key: "options", title: "Shortlisted options", body: "", ai: false, data: optionRows(props) },
    { key: "why", title: "Why these options", body: n.why, ai: true },
    { key: "pricing", title: template === "RENT" ? "Rent & charges" : "Price, taxes & payment", body: pricing(template, props, plan), ai: false },
    { key: "process", title: "How it works", body: PROCESS[template] ?? PROCESS.SALE, ai: false },
    { key: "terms", title: "Terms", body: terms(template, validUntil), ai: false },
    { key: "next", title: "Next step", body: n.next, ai: true },
  ];
  return { sections, usedAi: Boolean(ai) };
}
