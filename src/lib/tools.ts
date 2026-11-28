import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import {
  business,
  categories,
  getProduct,
  productSummary,
  searchProducts,
  type ProductSummary,
} from "./catalog";
import { upsertLead } from "./leads";

export interface ToolContext {
  sessionId: string;
  language: string;
}

/** What the browser is told about a tool call, besides the model's text. */
export type UiEvent =
  | { type: "products"; items: ProductSummary[] }
  | { type: "lead_saved" }
  | { type: "handoff"; whatsapp: string; phone: string };

export interface ToolOutcome {
  /** JSON string returned to the model as the tool_result. */
  content: string;
  isError?: boolean;
  ui?: UiEvent;
}

const SearchInput = z.object({
  query: z.string().max(200).optional().describe("Keywords in Arabic or English, e.g. 'جوال كاميرا' or 'gaming laptop'"),
  category: z.enum(categories() as [string, ...string[]]).optional().describe("Restrict to one category"),
  max_price: z.number().positive().optional().describe(`Maximum price in ${business.currency}`),
  min_price: z.number().nonnegative().optional().describe(`Minimum price in ${business.currency}`),
  in_stock_only: z.boolean().optional().describe("Only return products currently in stock"),
});

const DetailsInput = z.object({
  product_id: z.string().describe("Product id from search_products"),
});

const phonePattern = /^\+?[0-9\s()-]{7,20}$/;

/**
 * Convert Arabic-Indic (٠-٩) and Persian (۰-۹) digits to 0-9, and drop
 * direction marks pasted from RTL text, so "٠٥٥ ١٢٣ ٤٥٦٧" is accepted.
 */
export function normalizeDigits(text: string): string {
  return text
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .trim();
}

/** Normalize the phone field, if any, before schema validation. */
function withNormalizedPhone(input: unknown): unknown {
  if (input && typeof input === "object" && typeof (input as { phone?: unknown }).phone === "string") {
    return { ...input, phone: normalizeDigits((input as { phone: string }).phone) };
  }
  return input;
}

const LeadInput = z.object({
  name: z.string().min(1).max(100),
  phone: z.string().regex(phonePattern).optional().describe("Customer phone/WhatsApp number as they gave it"),
  email: z.string().email().optional(),
  city: z.string().max(100).optional(),
  interested_in: z.array(z.string().max(100)).max(10).describe("Product ids or short descriptions of what they want"),
  budget: z.string().max(100).optional(),
  preferred_contact: z.enum(["whatsapp", "call", "email"]).optional(),
  notes: z.string().max(1000).optional().describe("Anything a sales rep should know before calling, in English"),
});

const HandoffInput = z.object({
  reason: z.string().max(500).describe("Why a human is needed, in English"),
  name: z.string().max(100).optional(),
  phone: z.string().regex(phonePattern).optional(),
});

function jsonSchema(schema: z.ZodType): Anthropic.Beta.BetaTool.InputSchema {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  delete json.$schema;
  return json as Anthropic.Beta.BetaTool.InputSchema;
}

export const toolDefinitions: Anthropic.Beta.BetaTool[] = [
  {
    name: "search_products",
    description:
      "Search the store catalog. Use it before recommending or quoting any product, since prices and stock change. " +
      "Returns up to 5 matches with prices and stock status. Products found are shown to the customer as cards.",
    input_schema: jsonSchema(SearchInput),
    eager_input_streaming: true,
  },
  {
    name: "get_product_details",
    description: "Get full details, specs, price and stock for one product by id.",
    input_schema: jsonSchema(DetailsInput),
    eager_input_streaming: true,
  },
  {
    name: "save_lead",
    description:
      "Save the customer's contact details so a sales rep can follow up. Call only after the customer has agreed to be " +
      "contacted and has given at least a name and a phone number or email. Calling again in the same chat updates the lead.",
    input_schema: jsonSchema(LeadInput),
    eager_input_streaming: true,
  },
  {
    name: "request_human",
    description:
      "Hand the chat to a human sales rep: when the customer asks for a person, wants a custom quote or bulk order, " +
      "has a complaint, or asks something you cannot answer from the catalog and policies. Returns the store's contact numbers.",
    input_schema: jsonSchema(HandoffInput),
    eager_input_streaming: true,
  },
];

function ok(data: unknown, ui?: UiEvent): ToolOutcome {
  return { content: JSON.stringify(data), ui };
}

function fail(message: string): ToolOutcome {
  return { content: JSON.stringify({ error: message }), isError: true };
}

export async function runTool(name: string, rawInput: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  switch (name) {
    case "search_products": {
      const parsed = SearchInput.safeParse(rawInput);
      if (!parsed.success) return fail(`Invalid input: ${parsed.error.message}`);
      const { query, category, max_price, min_price, in_stock_only } = parsed.data;
      const found = searchProducts({
        query,
        category,
        maxPrice: max_price,
        minPrice: min_price,
        inStockOnly: in_stock_only,
        limit: 5,
      }).map(productSummary);
      if (found.length === 0) {
        return ok({ results: [], hint: `No matches. Available categories: ${categories().join(", ")}` });
      }
      return ok({ results: found }, { type: "products", items: found });
    }

    case "get_product_details": {
      const parsed = DetailsInput.safeParse(rawInput);
      if (!parsed.success) return fail(`Invalid input: ${parsed.error.message}`);
      const product = getProduct(parsed.data.product_id);
      if (!product) return fail(`No product with id ${parsed.data.product_id}`);
      return ok(productSummary(product));
    }

    case "save_lead": {
      const parsed = LeadInput.safeParse(withNormalizedPhone(rawInput));
      if (!parsed.success) return fail(`Invalid input: ${parsed.error.message}`);
      const d = parsed.data;
      if (!d.phone && !d.email) return fail("A phone number or email is required. Ask the customer for one.");
      await upsertLead({
        sessionId: ctx.sessionId,
        status: "new",
        name: d.name,
        phone: d.phone,
        email: d.email,
        city: d.city,
        interestedIn: d.interested_in,
        budget: d.budget,
        preferredContact: d.preferred_contact,
        notes: d.notes,
        language: ctx.language,
      });
      return ok({ saved: true, message: "Lead saved. A sales rep will contact the customer during working hours." }, {
        type: "lead_saved",
      });
    }

    case "request_human": {
      const parsed = HandoffInput.safeParse(withNormalizedPhone(rawInput));
      if (!parsed.success) return fail(`Invalid input: ${parsed.error.message}`);
      const d = parsed.data;
      await upsertLead({
        sessionId: ctx.sessionId,
        status: "handoff",
        name: d.name ?? "",
        phone: d.phone,
        interestedIn: [],
        notes: `Handoff requested: ${d.reason}`,
        language: ctx.language,
      });
      return ok(
        {
          handedOff: true,
          whatsapp: business.contact.whatsapp,
          phone: business.contact.phone,
          hours: business.policies.hours,
        },
        { type: "handoff", whatsapp: business.contact.whatsapp, phone: business.contact.phone },
      );
    }

    default:
      return fail(`Unknown tool ${name}`);
  }
}
