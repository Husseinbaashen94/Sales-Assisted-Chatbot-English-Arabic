import { timingSafeEqual } from "crypto";
import { listLeads } from "@/lib/leads";

function authorized(req: Request): boolean {
  const expected = process.env.ADMIN_TOKEN;
  if (!expected) return false;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  if (!process.env.ADMIN_TOKEN) {
    return Response.json({ error: "ADMIN_TOKEN is not set on the server" }, { status: 503 });
  }
  if (!authorized(req)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json({ leads: await listLeads() });
}
