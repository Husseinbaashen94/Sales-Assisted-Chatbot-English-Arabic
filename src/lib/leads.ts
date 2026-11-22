import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";

export type LeadStatus = "new" | "handoff";

export interface Lead {
  id: string;
  createdAt: string;
  updatedAt: string;
  sessionId: string;
  status: LeadStatus;
  name: string;
  phone?: string;
  email?: string;
  city?: string;
  interestedIn: string[];
  budget?: string;
  preferredContact?: "whatsapp" | "call" | "email";
  notes?: string;
  language: string;
}

export type LeadInput = Omit<Lead, "id" | "createdAt" | "updatedAt">;

function storePath(): string {
  const dir = process.env.DATA_DIR ?? path.join(process.cwd(), ".data");
  return path.join(dir, "leads.json");
}

// Serialize writes within this process so concurrent chats don't clobber the file.
let queue: Promise<unknown> = Promise.resolve();
function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => undefined);
  return next;
}

async function readAll(): Promise<Lead[]> {
  try {
    return JSON.parse(await fs.readFile(storePath(), "utf8")) as Lead[];
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
}

async function writeAll(leads: Lead[]): Promise<void> {
  const file = storePath();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(leads, null, 2), "utf8");
  await fs.rename(tmp, file);
}

/**
 * Create a lead, or update the existing one for this chat session, so a
 * customer who corrects their phone number doesn't become two leads.
 */
export function upsertLead(input: LeadInput): Promise<Lead> {
  return serialized(async () => {
    const leads = await readAll();
    const now = new Date().toISOString();
    const existing = leads.find((l) => l.sessionId === input.sessionId);
    if (existing) {
      const merged: Lead = {
        ...existing,
        ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined && v !== "")),
        interestedIn: [...new Set([...existing.interestedIn, ...input.interestedIn])],
        // A handoff request is never downgraded back to a plain lead.
        status: existing.status === "handoff" ? "handoff" : input.status,
        updatedAt: now,
      };
      leads[leads.indexOf(existing)] = merged;
      await writeAll(leads);
      return merged;
    }
    const lead: Lead = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
    leads.push(lead);
    await writeAll(leads);
    return lead;
  });
}

export async function listLeads(): Promise<Lead[]> {
  const leads = await readAll();
  return leads.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
