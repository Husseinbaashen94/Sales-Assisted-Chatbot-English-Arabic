import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { beforeEach, describe, expect, it } from "vitest";
import { listLeads } from "@/lib/leads";
import { normalizeDigits, runTool, toolDefinitions } from "@/lib/tools";

const ctx = { sessionId: "session-123456", language: "ar" };

beforeEach(() => {
  process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "leads-"));
});

describe("tool definitions", () => {
  it("produce object schemas without $schema", () => {
    for (const t of toolDefinitions) {
      expect(t.input_schema.type).toBe("object");
      expect(t.input_schema).not.toHaveProperty("$schema");
    }
  });
});

describe("search_products", () => {
  it("returns results and a products UI event", async () => {
    const out = await runTool("search_products", { query: "ايفون" }, ctx);
    expect(out.isError).toBeFalsy();
    expect(JSON.parse(out.content).results[0].id).toBe("iphone-17-pro-256");
    expect(out.ui?.type).toBe("products");
  });

  it("rejects invalid input as a tool error", async () => {
    const out = await runTool("search_products", { max_price: "cheap" }, ctx);
    expect(out.isError).toBe(true);
  });
});

describe("save_lead", () => {
  it("requires a phone or email", async () => {
    const out = await runTool("save_lead", { name: "أحمد", interested_in: ["iphone"] }, ctx);
    expect(out.isError).toBe(true);
    expect(await listLeads()).toHaveLength(0);
  });

  it("saves, then updates the same lead within a session", async () => {
    await runTool("save_lead", { name: "أحمد", phone: "+966 55 111 2222", interested_in: ["iphone-17-pro-256"] }, ctx);
    await runTool(
      "save_lead",
      { name: "أحمد", phone: "+966 55 111 3333", interested_in: ["airpods-pro-3"], city: "جدة" },
      ctx,
    );
    const leads = await listLeads();
    expect(leads).toHaveLength(1);
    expect(leads[0].phone).toBe("+966 55 111 3333");
    expect(leads[0].city).toBe("جدة");
    expect(leads[0].interestedIn).toEqual(["iphone-17-pro-256", "airpods-pro-3"]);
  });

  it("keeps handoff status when a lead is saved afterwards", async () => {
    const handoff = await runTool("request_human", { reason: "bulk order for 20 laptops" }, ctx);
    expect(handoff.ui?.type).toBe("handoff");
    await runTool("save_lead", { name: "Sara", email: "sara@example.com", interested_in: ["hp-15-i5"] }, ctx);
    const [lead] = await listLeads();
    expect(lead.status).toBe("handoff");
    expect(lead.name).toBe("Sara");
  });

  it("does not wipe a saved name when handoff is requested later", async () => {
    await runTool("save_lead", { name: "خالد", phone: "0551112222", interested_in: [] }, ctx);
    await runTool("request_human", { reason: "wants a custom quote" }, ctx);
    const [lead] = await listLeads();
    expect(lead.name).toBe("خالد");
    expect(lead.status).toBe("handoff");
  });

  it("accepts phone numbers typed in Arabic-Indic digits", async () => {
    const out = await runTool("save_lead", { name: "نورة", phone: "٠٥٥ ١٢٣ ٤٥٦٧", interested_in: [] }, ctx);
    expect(out.isError).toBeFalsy();
    const [lead] = await listLeads();
    expect(lead.phone).toBe("055 123 4567");
  });
});

describe("normalizeDigits", () => {
  it("converts Arabic-Indic and Persian digits and strips direction marks", () => {
    expect(normalizeDigits("\u200f+٩٦٦ ۵۵۱")).toBe("+966 551");
  });
});
