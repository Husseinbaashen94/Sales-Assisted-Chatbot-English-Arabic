import { describe, expect, it } from "vitest";
import { normalize, searchProducts } from "@/lib/catalog";

describe("normalize", () => {
  it("folds Arabic letter variants and strips diacritics", () => {
    expect(normalize("أَيفون")).toBe(normalize("ايفون"));
    expect(normalize("شاشة")).toBe(normalize("شاشه"));
    expect(normalize("مستشفى")).toBe(normalize("مستشفي"));
  });
});

describe("searchProducts", () => {
  it("finds products from Arabic queries with the definite article", () => {
    const ids = searchProducts({ query: "السماعات" }).map((p) => p.id);
    expect(ids).toContain("airpods-pro-3");
    expect(ids).toContain("sony-wh1000xm6");
  });

  it("finds products from English queries", () => {
    expect(searchProducts({ query: "gaming laptop" })[0].id).toBe("lenovo-legion-5-rtx5060");
  });

  it("filters by budget using the sale price", () => {
    const results = searchProducts({ category: "laptops", maxPrice: 3000 });
    expect(results.map((p) => p.id)).toEqual(["hp-15-i5"]);
  });

  it("can exclude out-of-stock products", () => {
    const ids = searchProducts({ query: "سماعة", inStockOnly: true }).map((p) => p.id);
    expect(ids).not.toContain("sony-wh1000xm6");
  });

  it("returns nothing for unrelated queries", () => {
    expect(searchProducts({ query: "ثلاجة" })).toEqual([]);
  });
});
