// Event-driven workflow engine.
// The core only *emits* business events. Workflows are self-contained modules that declare which events
// they listen to and what they do. Adding a workflow (invoice generation, client onboarding, …) means
// adding one registerWorkflow() call in a module — the CRM, data model and other workflows stay untouched.
import { db } from "./db";

export type WorkflowEvent =
  | "lead.created"
  | "message.received"
  | "document.processed"
  | "proposal.sent"
  | "proposal.viewed"
  | "proposal.accepted"
  | "proposal.declined"
  | "deal.completed";

export type WorkflowContext = { agencyId: string; event: WorkflowEvent; entityId: string; payload: Record<string, unknown> };
export type WorkflowResult = string | void | { skipped: string };

export type Workflow = {
  key: string;
  name: string;
  description: string;
  on: WorkflowEvent[];
  run: (ctx: WorkflowContext) => Promise<WorkflowResult>;
};

const registry = new Map<string, Workflow>();

export function registerWorkflow(w: Workflow) {
  registry.set(w.key, w);
}

let loaded: Promise<unknown> | null = null;
async function load() {
  loaded ??= import("./workflows-builtin");
  await loaded;
}

export async function listWorkflows() {
  await load();
  return [...registry.values()];
}

/**
 * Fire an event. Every enabled workflow listening to it runs; each run is logged with its outcome.
 * A failing workflow never breaks the action that emitted the event.
 */
export async function emit(event: WorkflowEvent, agencyId: string, entityId: string, payload: Record<string, unknown> = {}) {
  await load();
  const agency = await db.agency.findUnique({ where: { id: agencyId }, select: { disabledWorkflows: true } });
  const off = new Set((agency?.disabledWorkflows ?? "").split(",").filter(Boolean));
  for (const w of registry.values()) {
    if (!w.on.includes(event)) continue;
    const started = Date.now();
    if (off.has(w.key)) {
      await db.workflowRun.create({ data: { agencyId, workflow: w.key, event, entityId, status: "SKIPPED", detail: "disabled" } });
      continue;
    }
    try {
      const r = await w.run({ agencyId, event, entityId, payload });
      const skipped = r && typeof r === "object" ? r.skipped : null;
      await db.workflowRun.create({ data: { agencyId, workflow: w.key, event, entityId, status: skipped ? "SKIPPED" : "OK", detail: (skipped ?? (r as string | undefined) ?? null)?.slice(0, 500), ms: Date.now() - started } });
    } catch (e) {
      console.error(`[workflow] ${w.key} failed on ${event}`, e);
      await db.workflowRun.create({ data: { agencyId, workflow: w.key, event, entityId, status: "ERROR", detail: (e instanceof Error ? e.message : String(e)).slice(0, 500), ms: Date.now() - started } });
    }
  }
}

/** Fire-and-forget variant for request paths that must stay fast. */
export function emitSafe(event: WorkflowEvent, agencyId: string, entityId: string, payload: Record<string, unknown> = {}) {
  return emit(event, agencyId, entityId, payload).catch((e) => console.error("[workflow] emit failed", e));
}
