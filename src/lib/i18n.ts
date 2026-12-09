import { cookies } from "next/headers";

export type Lang = "en" | "ur";

const ur: Record<string, string> = {
  Dashboard: "ڈیش بورڈ",
  Leads: "لیڈز",
  Inbox: "واٹس ایپ ان باکس",
  Society: "سوسائٹی",
  Proposals: "پروپوزل",
  Automations: "آٹومیشن",
  Rentals: "کرایہ داری",
  Construction: "تعمیرات",
  Accounts: "حسابات",
  "HR & payroll": "عملہ اور تنخواہ",
  Compliance: "کمپلائنس",
  Pipeline: "پائپ لائن",
  Inventory: "انوینٹری",
  Projects: "پروجیکٹس / سوسائٹیز",
  Deals: "ڈیلز",
  Collections: "وصولیاں",
  Marketplace: "ڈیلر مارکیٹ",
  "Tax calculator": "ٹیکس کیلکولیٹر",
  Team: "ٹیم",
  Settings: "سیٹنگز",
  "Activity log": "سرگرمی ریکارڈ",
  Search: "تلاش",
  "Log out": "لاگ آؤٹ",
  "New lead": "نئی لیڈ",
  "Add property": "پراپرٹی شامل کریں",
  "New deal": "نئی ڈیل",
  "Follow-ups today": "آج کے فالو اپ",
  "Overdue follow-ups": "تاخیر شدہ فالو اپ",
  "Hot leads": "گرم لیڈز",
  "New leads (7 days)": "نئی لیڈز (7 دن)",
  "Available inventory": "دستیاب انوینٹری",
  "On hold": "ہولڈ پر",
  "Sold this month": "اس مہینے فروخت",
  "Due this month": "اس مہینے واجب الادا",
  Overdue: "تاخیر شدہ",
  "Collected this month": "اس مہینے وصول",
  "Leads by source": "ذریعہ کے حساب سے لیڈز",
  "Agent performance": "ایجنٹ کارکردگی",
  "Recent activity": "حالیہ سرگرمی",
  Name: "نام",
  Phone: "فون",
  Source: "ذریعہ",
  Stage: "مرحلہ",
  Requirement: "ضرورت",
  "Next follow-up": "اگلا فالو اپ",
  Agent: "ایجنٹ",
  Save: "محفوظ کریں",
  Price: "قیمت",
  Size: "سائز",
  Area: "علاقہ",
  Status: "حالت",
  Type: "قسم",
  City: "شہر",
  "Ask in Urdu or English…": "اردو یا انگریزی میں پوچھیں…",
};

export async function getLang(): Promise<Lang> {
  const jar = await cookies();
  return jar.get("lang")?.value === "ur" ? "ur" : "en";
}

export function translator(lang: Lang) {
  return (s: string) => (lang === "ur" ? ur[s] ?? s : s);
}

export async function getT() {
  return translator(await getLang());
}
