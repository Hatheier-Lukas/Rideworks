import test from "node:test";
import assert from "node:assert/strict";
import { validateProduct } from "../api/products.js";

const product = {
  id: "spec-test",
  name: "Test product",
  variants: [{
    sku: "SPEC-TEST-1",
    name: "Standard",
    price: 12.5,
    compareAtPrice: null,
    stock: 0,
    lowStock: 3
  }]
};

test("validates and cleans editable technical product details", () => {
  const result = validateProduct({
    ...product,
    subcategory: "  Elektronik ",
    compatibility: "  Derbi D50B0, Minarelli AM6  ",
    variants: [{ ...product.variants[0], image: "https://images.example.com/product.jpg", sku: "SPEC-TEST-NEW", previousSku: "SPEC-TEST-1" }],
    technicalDetails: {
      productType: "  LED-Relais\n",
      weight: "35 g",
      extra: [{ label: "Anschluss", value: "  2-polig\t" }]
    }
  });
  assert.equal(result.technicalDetails.productType, "LED-Relais");
  assert.equal(result.technicalDetails.weight, "35 g");
  assert.deepEqual(result.technicalDetails.extra, [{ label: "Anschluss", value: "2-polig" }]);
  assert.equal(result.variants[0].previousSku, "SPEC-TEST-1");
  assert.equal(result.subcategory, "Elektronik");
  assert.equal(result.compatibility, "Derbi D50B0, Minarelli AM6");
  assert.equal(result.variants[0].image, "https://images.example.com/product.jpg");
  assert.deepEqual(result.variants[0].images, ["https://images.example.com/product.jpg"]);
});

test("accepts optional prices and validates variant image galleries and year ranges", () => {
  const result = validateProduct({
    ...product,
    yearFrom: 2018,
    yearTo: 2024,
    variants: [{
      ...product.variants[0],
      price: 0,
      images: ["/images/relais.jpeg", "https://images.example.com/angle.jpg"]
    }, {
      sku: "SPEC-TEST-2",
      name: "Unbepreiste Variante",
      price: null,
      stock: 0,
      lowStock: 3,
      images: []
    }]
  });
  assert.equal(result.yearFrom, 2018);
  assert.equal(result.yearTo, 2024);
  assert.equal(result.variants[0].priceCents, 0);
  assert.deepEqual(result.variants[0].images, ["/images/relais.jpeg", "https://images.example.com/angle.jpg"]);
  assert.equal(result.variants[1].priceCents, null);
  assert.deepEqual(result.variants[1].images, []);
  assert.throws(() => validateProduct({
    ...product,
    variants: [{ ...product.variants[0], images: Array(9).fill("/images/relais.jpeg") }]
  }), /höchstens 8 Produktbilder/);
  assert.throws(() => validateProduct({
    ...product,
    variants: Array.from({ length: 2 }, (_, index) => ({
      ...product.variants[0],
      sku: `SPEC-TEST-${index + 1}`,
      images: Array(8).fill(`data:image/jpeg;base64,${"A".repeat(299900)}`)
    }))
  }), /Produktbilder sind zusammen zu groß/);
  assert.throws(() => validateProduct({ ...product, yearFrom: 2025, yearTo: 2024 }), /nicht nach/);
});

test("preserves safe description formatting and paragraph breaks", () => {
  const description = "<u>Produktmerkmale</u>\n\n• **Form:** Kompakt\n• Material: Kunststoff\n\nMontage vor dem Kauf prüfen.";
  const result = validateProduct({ ...product, description });
  assert.equal(result.description, description);
});

test("rejects invalid or oversized editable technical details", () => {
  assert.throws(() => validateProduct({
    ...product,
    technicalDetails: { voltage: { value: "12 V" } }
  }), /Text/);
  assert.throws(() => validateProduct({
    ...product,
    technicalDetails: { extra: [{ label: "", value: "Value" }] }
  }), /Merkmal und Wert/);
  assert.throws(() => validateProduct({
    ...product,
    technicalDetails: { extra: Array.from({ length: 31 }, (_, index) => ({ label: `Label ${index}`, value: "Value" })) }
  }), /höchstens 30/);
  assert.throws(() => validateProduct({
    ...product,
    variants: [{ ...product.variants[0], image: "http://images.example.com/product.jpg" }]
  }), /Produktbild/);
});
