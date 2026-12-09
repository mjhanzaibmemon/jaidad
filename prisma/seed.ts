// Demo data: one agency (owner, manager, 3 agents) + a second dealer that shares stock on the marketplace.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { acct, ensureChart, post } from "../src/lib/ledger";
import { generateMaintenanceBills } from "../src/lib/society";
import { generateRentInvoices } from "../src/lib/rentals";
import { ensureDefaultSequences } from "../src/lib/sequences";

const db = new PrismaClient();
const day = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * day);
const ahead = (d: number) => new Date(Date.now() + d * day);
const marla = (size: number, unit: string) => (unit === "KANAL" ? size * 20 : unit === "SQFT" ? size / 225 : unit === "SQYD" ? (size * 9) / 225 : size);

async function main() {
  // models without a relation to Agency are cleaned explicitly
  const old = (await db.agency.findMany({ where: { users: { some: { email: { endsWith: "@demo.pk" } } } }, select: { id: true } })).map((a) => a.id);
  const inOld = { agencyId: { in: old } };
  await db.journalEntry.deleteMany({ where: inOld });
  await db.account.deleteMany({ where: inOld });
  for (const m of [db.expense, db.ballot, db.transferRequest, db.maintenanceBill, db.lease, db.budgetLine, db.purchaseOrder, db.contractorBill, db.employee, db.payrollRun, db.kycRecord, db.strLog, db.document, db.proposal, db.sequence, db.task, db.workflowRun] as unknown as { deleteMany: (a: object) => Promise<unknown> }[]) await m.deleteMany({ where: inOld });
  await db.agency.deleteMany({ where: { id: { in: old } } });
  const pw = await bcrypt.hash("demo1234", 10);

  const agency = await db.agency.create({
    data: {
      name: "Al-Noor Estate & Builders", city: "Lahore", phone: "042-35700000", address: "Plaza 12, Phase 6 Commercial, DHA Lahore",
      type: "AGENCY", plan: "TRIAL", trialEndsAt: ahead(12), dnfbpNumber: "DNFBP-RE-0000",
      bankName: "Meezan Bank (demo)", bankTitle: "Al-Noor Estate & Builders", iban: "PK00MEZN0000000000000000", raastId: "03001110000", jazzcashNumber: "03001110000", easypaisaNumber: "03451110000",
      paymentNote: "Cheque Al-Noor Estate & Builders ke naam. Cash sirf office mein receipt ke saath.",
      users: {
        create: [
          { name: "Shah Jahan", email: "owner@demo.pk", phone: "03001110000", role: "OWNER", passwordHash: pw },
          { name: "Usman Tariq", email: "manager@demo.pk", phone: "03001110001", role: "MANAGER", passwordHash: pw },
          { name: "Bilal Ahmed", email: "bilal@demo.pk", phone: "03001110002", role: "AGENT", passwordHash: pw },
          { name: "Ayesha Khan", email: "ayesha@demo.pk", phone: "03001110003", role: "AGENT", passwordHash: pw },
          { name: "Hamza Iqbal", email: "hamza@demo.pk", phone: "03001110004", role: "AGENT", passwordHash: pw },
        ],
      },
    },
    include: { users: true },
  });
  const [owner, , bilal, ayesha, hamza] = agency.users.sort((a, b) => a.email.localeCompare(b.email)).reduce((acc, u) => {
    const order = ["owner@demo.pk", "manager@demo.pk", "bilal@demo.pk", "ayesha@demo.pk", "hamza@demo.pk"];
    acc[order.indexOf(u.email)] = u;
    return acc;
  }, [] as typeof agency.users);
  const agents = [bilal, ayesha, hamza];
  const A = agency.id;

  const dha = await db.project.create({ data: { agencyId: A, name: "DHA Lahore Phase 9 Prism", city: "Lahore", developer: "DHA", authority: "DHA", approvalStatus: "APPROVED", blocks: "A, B, C, D" } });
  const bahria = await db.project.create({ data: { agencyId: A, name: "Bahria Town Lahore", city: "Lahore", developer: "Bahria Town", authority: "LDA", approvalStatus: "APPROVED", blocks: "Sector C, Sector E, Overseas B" } });
  await db.project.create({ data: { agencyId: A, name: "Green Valley Farms (example)", city: "Lahore", authority: "LDA", approvalStatus: "ILLEGAL", blocks: "A", legalSourceUrl: "https://www.lda.gov.pk" } });

  const props: { title?: string; type: string; category?: string; area: string; block?: string; plotNo?: string; size: number; unit?: string; price: number; bedrooms?: number; corner?: boolean; park?: boolean; status?: string; projectId?: string; shared?: boolean; verified?: boolean; fileStatus?: string; city?: string }[] = [
    { type: "PLOT", area: "DHA Phase 6", block: "Block C", plotNo: "412", size: 10, price: 2.95e7, corner: true, verified: true, shared: true },
    { type: "PLOT", area: "DHA Phase 6", block: "Block L", plotNo: "88", size: 10, price: 2.75e7 },
    { type: "PLOT", area: "DHA Phase 6", block: "Block N", plotNo: "1203", size: 1, unit: "KANAL", price: 5.4e7, park: true },
    { type: "HOUSE", area: "DHA Phase 5", block: "Block D", plotNo: "221", size: 10, price: 6.2e7, bedrooms: 5, verified: true },
    { type: "HOUSE", area: "DHA Phase 5", block: "Block K", size: 1, unit: "KANAL", price: 1.15e8, bedrooms: 6, corner: true },
    { type: "FILE", area: "DHA Lahore Phase 9 Prism", size: 5, price: 6.5e6, fileStatus: "OPEN", projectId: dha.id },
    { type: "FILE", area: "DHA Lahore Phase 9 Prism", size: 10, price: 1.25e7, fileStatus: "ALLOCATED", projectId: dha.id, block: "Block C" },
    { type: "PLOT", area: "Bahria Town Lahore", block: "Sector C", plotNo: "57", size: 5, price: 1.05e7, projectId: bahria.id, shared: true },
    { type: "PLOT", area: "Bahria Town Lahore", block: "Sector E", plotNo: "310", size: 8, price: 1.6e7, projectId: bahria.id },
    { type: "HOUSE", area: "Bahria Town Lahore", block: "Overseas B", size: 10, price: 4.1e7, bedrooms: 5, projectId: bahria.id, status: "HOLD" },
    { type: "HOUSE", category: "RENT", area: "Bahria Town Lahore", block: "Sector C", size: 5, price: 75000, bedrooms: 3, projectId: bahria.id },
    { type: "FLAT", category: "RENT", area: "Gulberg III", size: 1200, unit: "SQFT", price: 120000, bedrooms: 2 },
    { type: "HOUSE", area: "Johar Town", block: "Block R", size: 7, price: 2.6e7, bedrooms: 4 },
    { type: "SHOP", area: "DHA Phase 6", block: "CCA", size: 4, price: 1.8e8, status: "SOLD" },
    { type: "PLOT", area: "Lake City", block: "Sector M-7", size: 1, unit: "KANAL", price: 2.4e7, corner: true },
    { type: "FLAT", area: "Gulberg III", size: 1650, unit: "SQFT", price: 3.4e7, bedrooms: 3 },
  ];
  const created = [];
  for (const p of props) {
    const unit = p.unit ?? "MARLA";
    const label = unit === "KANAL" ? `${p.size} Kanal` : unit === "SQFT" ? `${p.size} sq ft` : `${p.size} Marla`;
    created.push(await db.property.create({
      data: {
        agencyId: A, projectId: p.projectId, category: p.category ?? "SALE", type: p.type, city: p.city ?? "Lahore", area: p.area, block: p.block, plotNo: p.plotNo,
        size: p.size, sizeUnit: unit, sizeMarla: marla(p.size, unit), price: p.price, bedrooms: p.bedrooms, corner: !!p.corner, parkFacing: !!p.park,
        status: p.status ?? "AVAILABLE", holdUntil: p.status === "HOLD" ? ahead(1) : null, holdById: p.status === "HOLD" ? bilal.id : null,
        sharedOnMarket: !!p.shared, verified: !!p.verified, fileStatus: p.fileStatus,
        title: p.title ?? `${label} ${p.type === "FILE" ? "file" : p.type.toLowerCase()} ${p.category === "RENT" ? "for rent" : ""} ${p.block ? p.block + ", " : ""}${p.area}`.replace(/\s+/g, " "),
        ownerName: "Malik Riaz Ahmed", ownerPhone: "0321" + String(1000000 + created.length * 1371).slice(0, 7), ownerCnic: "35202-1234567-1",
      },
    }));
  }

  const leads: { name: string; phone: string; source: string; stage: string; temp: string; purpose?: string; type?: string; area?: string; sMin?: number; sMax?: number; bMin?: number; bMax?: number; notes?: string; follow: number; overseas?: string }[] = [
    { name: "Ahmed Raza", phone: "03004561234", source: "ZAMEEN", stage: "VISIT", temp: "HOT", type: "PLOT", area: "DHA Phase 6", sMin: 9.5, sMax: 10.5, bMax: 3e7, notes: "Corner pasand hai, cash buyer", follow: 0 },
    { name: "Sana Malik", phone: "03214567890", source: "FACEBOOK", stage: "NEW", temp: "WARM", purpose: "RENT", type: "HOUSE", area: "Bahria Town", sMin: 5, sMax: 5, bMax: 80000, notes: "Family, school ke qareeb", follow: 0 },
    { name: "Imran Chaudhry", phone: "03331239876", source: "WALK_IN", stage: "NEGOTIATION", temp: "HOT", type: "HOUSE", area: "DHA Phase 5", sMin: 10, sMax: 20, bMin: 5e7, bMax: 7e7, follow: -1 },
    { name: "Fatima Noor", phone: "03451112233", source: "GRAANA", stage: "CONTACTED", temp: "WARM", type: "FILE", area: "DHA Lahore Phase 9 Prism", sMin: 5, sMax: 10, bMax: 1.3e7, notes: "Investment ke liye", follow: 1, purpose: "INVEST" },
    { name: "Khalid Mehmood (UAE)", phone: "+971501234567", source: "WEBSITE", stage: "CONTACTED", temp: "HOT", type: "HOUSE", area: "Bahria Town Lahore", sMin: 10, sMax: 10, bMax: 4.5e7, notes: "Dubai mein hain, video call par visit", follow: 0, overseas: "UAE" },
    { name: "Zainab Hussain", phone: "03007778899", source: "OLX", stage: "NEW", temp: "COLD", purpose: "RENT", type: "FLAT", area: "Gulberg", bMax: 130000, follow: -3 },
    { name: "Omar Farooq", phone: "03019988776", source: "REFERRAL", stage: "TOKEN", temp: "HOT", type: "PLOT", area: "Bahria Town Lahore", sMin: 5, sMax: 5, bMax: 1.1e7, follow: 2 },
    { name: "Hira Aslam", phone: "03125556677", source: "INSTAGRAM", stage: "LOST", temp: "COLD", type: "HOUSE", area: "Johar Town", bMax: 2e7, notes: "Budget kam tha", follow: -10 },
    { name: "Tariq Jameel", phone: "03224443322", source: "ZAMEEN", stage: "NEW", temp: "WARM", type: "PLOT", area: "Lake City", sMin: 20, sMax: 20, bMax: 2.5e7, follow: 0 },
    { name: "Nadia Pervez (UK)", phone: "+447700900123", source: "WEBSITE", stage: "NEW", temp: "WARM", type: "FILE", area: "DHA Lahore Phase 9 Prism", sMin: 10, sMax: 10, bMax: 1.3e7, follow: 1, overseas: "UK" },
  ];
  const leadRows = [];
  for (const [i, l] of leads.entries()) {
    const lead = await db.lead.create({
      data: {
        agencyId: A, assignedId: agents[i % 3].id, name: l.name, phone: l.phone, source: l.source, stage: l.stage, temperature: l.temp, purpose: l.purpose ?? "BUY",
        propertyType: l.type, city: "Lahore", area: l.area, sizeMin: l.sMin, sizeMax: l.sMax, budgetMin: l.bMin, budgetMax: l.bMax, notes: l.notes,
        overseas: !!l.overseas, country: l.overseas, timezone: l.overseas === "UAE" ? "Asia/Dubai" : l.overseas === "UK" ? "Europe/London" : null,
        nextFollowUp: new Date(Date.now() + l.follow * day + 3 * 3600_000), createdAt: ago(10 - i), lostReason: l.stage === "LOST" ? "Budget kam" : null,
      },
    });
    leadRows.push(lead);
    await db.activity.createMany({
      data: [
        { agencyId: A, leadId: lead.id, userId: agents[i % 3].id, type: "SYSTEM", body: `Lead created (${l.source})`, createdAt: ago(10 - i) },
        ...(l.stage !== "NEW" ? [{ agencyId: A, leadId: lead.id, userId: agents[i % 3].id, type: "CALL", body: "Call ki, requirement confirm. Options WhatsApp par bhejne hain.", createdAt: ago(8 - i / 2) }] : []),
      ],
    });
  }

  // Deal 1: installment plan on a DHA file (overseas investor style)
  const file = created[6];
  const d1 = await db.deal.create({
    data: { agencyId: A, propertyId: file.id, leadId: leadRows[3].id, agentId: ayesha.id, title: file.title, buyerName: "Fatima Noor", buyerPhone: "03451112233", buyerCnic: "35201-7654321-0", sellerName: "Malik Riaz Ahmed", price: 1.25e7, tokenAmount: 5e5, commissionPct: 1, commissionSplitAgent: 30, stage: "DOCS", createdAt: ago(95), portalToken: "demo-fatima-portal" },
  });
  const plan = [{ label: "Token / Bayana", dueDate: ago(95), amount: 5e5 }, { label: "Down payment", dueDate: ago(90), amount: 2e6 }];
  for (let i = 1; i <= 12; i++) plan.push({ label: `Installment ${i}/12`, dueDate: new Date(Date.now() - 90 * day + i * 30 * day), amount: 8.33e5 });
  await db.installment.createMany({ data: plan.map((p) => ({ ...p, agencyId: A, dealId: d1.id })) });
  const insts = await db.installment.findMany({ where: { dealId: d1.id }, orderBy: { dueDate: "asc" } });
  for (const inst of insts.slice(0, 4)) {
    await db.installment.update({ where: { id: inst.id }, data: { paid: inst.amount, status: "PAID" } });
    await db.payment.create({ data: { agencyId: A, dealId: d1.id, installmentId: inst.id, amount: inst.amount, method: ["CASH", "IBFT", "RAAST", "JAZZCASH"][insts.indexOf(inst)], receivedAt: inst.dueDate } });
  }
  await db.payment.create({ data: { agencyId: A, dealId: d1.id, installmentId: insts[5].id, amount: 8.33e5, method: "PDC", reference: "HBL 004512", chequeDate: ahead(5), chequeStatus: "PENDING" } });

  // Deal 2: token on Bahria plot
  const plot = created[7];
  const d2 = await db.deal.create({
    data: { agencyId: A, propertyId: plot.id, leadId: leadRows[6].id, agentId: bilal.id, title: plot.title, buyerName: "Omar Farooq", buyerPhone: "03019988776", sellerName: "Malik Riaz Ahmed", price: 1.04e7, tokenAmount: 5e5, commissionPct: 1, commissionSplitAgent: 40, coBrokerName: "Star Properties", coBrokerSplit: 50, stage: "BAYANA", createdAt: ago(6) },
  });
  await db.installment.createMany({ data: [
    { agencyId: A, dealId: d2.id, label: "Token / Bayana", dueDate: ago(6), amount: 5e5, paid: 5e5, status: "PAID" },
    { agencyId: A, dealId: d2.id, label: "Balance at transfer", dueDate: ahead(20), amount: 9.9e6 },
  ] });
  await db.payment.create({ data: { agencyId: A, dealId: d2.id, amount: 5e5, method: "CASH", receivedAt: ago(6) } });
  await db.property.update({ where: { id: plot.id }, data: { status: "HOLD", holdById: bilal.id } });

  // Second dealer for the marketplace
  const star = await db.agency.create({
    data: { name: "Star Properties", city: "Lahore", phone: "03009990000", users: { create: { name: "Rashid Star", email: "star@demo.pk", role: "OWNER", passwordHash: pw } } },
  });
  const starStock = [
    { type: "PLOT", area: "DHA Phase 6", block: "Block J", size: 10, price: 2.85e7, corner: false },
    { type: "HOUSE", area: "Bahria Town Lahore", block: "Sector C", size: 10, price: 4.3e7, bedrooms: 5 },
    { type: "PLOT", area: "DHA Phase 7", block: "Block Z", size: 1, unit: "KANAL", price: 3.1e7 },
  ];
  for (const s of starStock) {
    const unit = s.unit ?? "MARLA";
    await db.property.create({ data: { agencyId: star.id, type: s.type, category: "SALE", city: "Lahore", area: s.area, block: s.block, size: s.size, sizeUnit: unit, sizeMarla: marla(s.size, unit), price: s.price, bedrooms: s.bedrooms, sharedOnMarket: true, coBrokeSplit: 50, verified: true, title: `${s.size} ${unit === "KANAL" ? "Kanal" : "Marla"} ${s.type.toLowerCase()} ${s.block}, ${s.area}` } });
  }

  // ---------------- ERP demo data ----------------
  await ensureChart(A);
  await post(A, { date: ago(120), memo: "Opening balance — owner capital", source: "MANUAL", createdBy: owner.name, lines: [{ sysKey: "BANK", debit: 5_000_000 }, { sysKey: "CASH", debit: 300_000 }, { sysKey: "CAPITAL", credit: 5_300_000 }] });
  const expAcc = async (code: string) => (await db.account.findFirst({ where: { agencyId: A, code } }))!.id;
  for (const [code, amount, vendor, days] of [["5300", 45000, "Zameen.com listing quota", 20], ["5300", 30000, "Facebook ads", 12], ["5200", 85000, "Office rent", 5], ["5210", 18500, "LESCO + PTCL", 3]] as const) {
    const bank = await acct(A, "BANK");
    const e = await db.expense.create({ data: { agencyId: A, date: ago(days), accountId: await expAcc(code), paidFromId: bank, amount, vendor, createdBy: owner.name } });
    await post(A, { date: e.date, memo: `Expense: ${vendor}`, source: "EXPENSE", sourceId: e.id, createdBy: owner.name, lines: [{ accountId: e.accountId, debit: amount }, { accountId: bank, credit: amount }] });
  }

  // Society: maintenance + transfer fee on Bahria; a sold unit with an owner
  await db.project.update({ where: { id: bahria.id }, data: { maintenancePerMarla: 120, transferFee: 25000 } });
  await db.property.update({ where: { id: created[8].id }, data: { status: "SOLD", ownerName: "Tariq Mehmood", ownerPhone: "03334445566", ownerCnic: "35202-5555555-5" } });
  await generateMaintenanceBills(A);

  // Balloting demo: 3 sold 5-marla files + 4 available 5-marla plots in DHA Prism
  for (const [i, name] of ["Asif Iqbal", "Rubina Shah", "Naveed Akhtar"].entries()) {
    await db.property.create({ data: { agencyId: A, projectId: dha.id, type: "FILE", category: "SALE", city: "Lahore", area: dha.name, size: 5, sizeUnit: "MARLA", sizeMarla: 5, price: 6.5e6, status: "SOLD", fileStatus: "ALLOCATED", ownerName: name, title: `5 Marla file #${101 + i}, ${dha.name}` } });
  }
  for (const n of [11, 12, 13, 14]) {
    await db.property.create({ data: { agencyId: A, projectId: dha.id, type: "PLOT", category: "SALE", city: "Lahore", area: dha.name, block: "Block D", plotNo: String(n), size: 5, sizeUnit: "MARLA", sizeMarla: 5, price: 7.2e6, title: `Plot ${n} Block D, 5 Marla, ${dha.name}` } });
  }
  await db.ballot.create({ data: { agencyId: A, projectId: dha.id, name: "5 Marla Block D balloting", sizeMarla: 5 } });

  // Rentals: agency-managed lease on the Bahria 5 marla house
  const rentHouse = created[10];
  const lease = await db.lease.create({ data: { agencyId: A, propertyId: rentHouse.id, title: rentHouse.title, tenantName: "Faisal Qureshi", tenantPhone: "03216667788", tenantCnic: "35201-1112223-3", landlordName: "Malik Riaz Ahmed", landlordPhone: rentHouse.ownerPhone, startDate: ago(95), endDate: ahead(270), monthlyRent: 75000, deposit: 150000, escalationPct: 10, dueDay: 5, commission: 75000, manageRent: true, policeRegNo: "LHR-TRS-2026-88412", policeRegDate: ago(93) } });
  await db.property.update({ where: { id: rentHouse.id }, data: { status: "RENTED" } });
  await post(A, { date: ago(95), memo: `Rent commission — ${lease.title}`, source: "LEASE_COMMISSION", sourceId: lease.id, lines: [{ sysKey: "AR_COMMISSION", debit: 75000 }, { sysKey: "COMMISSION_INCOME", credit: 75000 }] });
  await post(A, { date: ago(95), memo: `Security deposit — ${lease.tenantName}`, source: "LEASE_DEPOSIT", sourceId: lease.id, lines: [{ sysKey: "BANK", debit: 150000 }, { sysKey: "TENANT_DEPOSITS", credit: 150000 }] });
  await generateRentInvoices(A);
  const invs = await db.rentInvoice.findMany({ where: { leaseId: lease.id }, orderBy: { period: "asc" } });
  for (const inv of invs.slice(0, Math.max(0, invs.length - 1))) {
    await db.rentInvoice.update({ where: { id: inv.id }, data: { paid: inv.amount, paidAt: inv.dueDate, method: "IBFT" } });
    await post(A, { date: inv.dueDate, memo: `Rent received ${inv.period} — ${lease.tenantName}`, source: "RENT_PAY", sourceId: inv.id, lines: [{ sysKey: "BANK", debit: inv.amount }, { sysKey: "AR_RENT", credit: inv.amount }] });
  }

  // Construction budget on DHA Prism
  const heads = [["B01", "Grey structure", 5e7], ["B02", "Electrical & plumbing", 1.2e7], ["B03", "Finishing", 2.5e7]] as const;
  const lineIds: string[] = [];
  for (const [code, name, budget] of heads) lineIds.push((await db.budgetLine.create({ data: { agencyId: A, projectId: dha.id, code, name, budget } })).id);
  await db.project.update({ where: { id: dha.id }, data: { isConstruction: true } });
  await db.purchaseOrder.create({ data: { agencyId: A, projectId: dha.id, budgetLineId: lineIds[0], number: "PO-2026-0001", vendor: "Al-Madina Cement Traders", date: ago(10), items: JSON.stringify([{ item: "Cement", qty: 2000, unit: "bags", rate: 1450 }, { item: "Steel (sarya)", qty: 12, unit: "ton", rate: 265000 }]), total: 2000 * 1450 + 12 * 265000, status: "APPROVED", createdBy: owner.name } });
  await db.contractorBill.create({ data: { agencyId: A, projectId: dha.id, budgetLineId: lineIds[0], contractor: "Ustad Bashir & Sons", billNo: "IPC-1", date: ago(4), workDone: 3_500_000, retentionPct: 5, advanceRecovery: 0, netPayable: 3_325_000 } });

  // HR
  await db.employee.createMany({ data: [
    { agencyId: A, userId: bilal.id, name: bilal.name, designation: "Sales agent", basicSalary: 45000, allowances: 10000, joinDate: ago(400), phone: bilal.phone },
    { agencyId: A, userId: ayesha.id, name: ayesha.name, designation: "Senior sales agent", basicSalary: 60000, allowances: 12000, joinDate: ago(700), phone: ayesha.phone },
    { agencyId: A, name: "Shaukat Ali", designation: "Office boy", basicSalary: 32000, allowances: 3000, joinDate: ago(200) },
  ] });

  // Compliance
  await db.kycRecord.create({ data: { agencyId: A, dealId: d1.id, partyName: "Fatima Noor", role: "BUYER", cnic: "35201-7654321-0", occupation: "Doctor", sourceOfFunds: "Salary + savings", riskScore: 0, riskLevel: "LOW", status: "VERIFIED", verifiedBy: owner.name } });

  // Automations: default follow-up sequences + a couple of tasks
  await ensureDefaultSequences(A);
  await db.task.createMany({ data: [
    { agencyId: A, leadId: leadRows[0].id, assignedId: bilal.id, title: "Ahmed Raza ko Block C corner plot ke documents bhejein", dueAt: new Date(), source: "MANUAL" },
    { agencyId: A, leadId: leadRows[2].id, assignedId: hamza.id, title: "Imran Chaudhry — 1 kanal options ki list banayein", dueAt: ago(1), source: "MANUAL" },
  ] });

  await db.auditLog.create({ data: { agencyId: A, userId: owner.id, userName: owner.name, action: "SEED", entity: "Agency", detail: "Demo data loaded" } });
  console.log("Seeded. Login: owner@demo.pk / demo1234 (also manager@, bilal@, ayesha@, hamza@, star@demo.pk)");
}

main().finally(() => db.$disconnect());
