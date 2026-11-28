import type { ProductSummary } from "./catalog";

/** A chat bubble as the browser keeps it. */
export interface Message {
  id: string;
  role: "user" | "assistant";
  text: string;
  products?: ProductSummary[];
  leadSaved?: boolean;
  handoff?: { whatsapp: string; phone: string };
  error?: string;
  greeting?: boolean;
}

/**
 * The conversation as sent to the API: drop the greeting, empty bubbles, and
 * any question whose reply failed (the customer re-asks or retries those), then
 * keep the last 40 turns, starting with a customer message.
 */
export function toApiHistory(history: Message[]): { role: "user" | "assistant"; content: string }[] {
  const kept = history.filter((m, i) => {
    if (m.greeting || m.error || !m.text.trim()) return false;
    const reply = history[i + 1];
    return !(m.role === "user" && reply?.role === "assistant" && reply.error);
  });
  const payload = kept.map((m) => ({ role: m.role, content: m.text.slice(0, 4000) })).slice(-40);
  while (payload.length && payload[0].role !== "user") payload.shift();
  return payload;
}
