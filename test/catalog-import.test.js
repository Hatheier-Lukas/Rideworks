import test from "node:test";
import assert from "node:assert/strict";
import { importCatalogRows } from "../lib/catalog-import.js";

const existingRow = {
  sku: "SKU-EXISTING",
  name: "Updated part",
  category: "Motor",
  subcategory: "Cooling",
  description: "Updated description",
  compatibility: "AM6",
  yearFrom: 2018,
  yearTo: 2024,
  yearsProvided: true,
  priceCents: 1590,
  compareAtCents: 1990,
  stock: 7,
  active: true,
  image: "https://images.example.com/updated.jpg",
  images: ["https://images.example.com/updated.jpg", "https://images.example.com/side.jpg"],
  imagesProvided: true
};
const newRow = {
  ...existingRow,
  sku: "SKU-NEW",
  name: "New part",
  compareAtCents: null,
  active: false
};

function fakePool(existingRows) {
  const statements = [];
  const client = {
    async query(sql, values) {
      statements.push({ sql: sql.replace(/\s+/g, " ").trim(), values });
      if (sql.includes("SELECT p.id AS product_id")) return { rows: existingRows };
      return { rows: [] };
    },
    release() {}
  };
  return { statements, connect: async () => client };
}

test("upserts existing SKUs and creates new products transactionally", async () => {
  const pool = fakePool([{
    sku: "SKU-EXISTING",
    product_id: "product-existing",
    variant_name: "Existing variant",
    image: "/images/old.jpg"
  }]);
  const result = await importCatalogRows(pool, [existingRow, newRow]);
  assert.deepEqual(result, { updated: 1, created: 1, total: 2 });
  assert.equal(pool.statements[0].sql, "BEGIN");
  assert.ok(pool.statements.some(({ sql, values }) =>
    sql.startsWith("UPDATE products") && values[5] === true && values[6] === 2018 &&
    values[7] === 2024 && values[9] === "product-existing"
  ));
  assert.ok(pool.statements.some(({ sql, values }) =>
    sql.startsWith("UPDATE product_variants") && values[0] === 1590 && values[2] === 7 &&
    values[5] === true && values[6] === JSON.stringify(existingRow.images) && values[7] === "SKU-EXISTING"
  ));
  assert.ok(pool.statements.some(({ sql, values }) =>
    sql.startsWith("INSERT INTO products") && values[1] === "New part" && values[4] === "Cooling"
  ));
  assert.ok(pool.statements.some(({ sql, values }) =>
    sql.startsWith("INSERT INTO product_variants") && values[0] === "SKU-NEW" && values[5] === false
  ));
  assert.equal(pool.statements.at(-1).sql, "COMMIT");
});

test("keeps existing year ranges and gallery images when importing an older workbook", async () => {
  const legacyRow = { ...existingRow, yearsProvided: false, imagesProvided: false };
  const pool = fakePool([{
    sku: "SKU-EXISTING",
    product_id: "product-existing",
    year_from: 2017,
    year_to: 2022,
    images: ["/images/old.jpg", "/images/detail.jpg"],
    image: "/images/old.jpg"
  }]);
  await importCatalogRows(pool, [legacyRow]);
  const productUpdate = pool.statements.find(({ sql }) => sql.startsWith("UPDATE products"));
  const variantUpdate = pool.statements.find(({ sql }) => sql.startsWith("UPDATE product_variants"));
  assert.equal(productUpdate.values[5], false);
  assert.equal(variantUpdate.values[5], false);
  assert.match(productUpdate.sql, /CASE WHEN \$6 THEN \$7 ELSE year_from END/);
  assert.match(variantUpdate.sql, /CASE WHEN \$6 THEN \$7::jsonb/);
});

test("rolls the whole import back if a database write fails", async () => {
  const statements = [];
  const client = {
    async query(sql) {
      statements.push(sql.replace(/\s+/g, " ").trim());
      if (sql.includes("SELECT p.id AS product_id")) return { rows: [] };
      if (sql.includes("INSERT INTO products")) throw Object.assign(new Error("conflict"), { code: "23505" });
      return { rows: [] };
    },
    release() {}
  };
  await assert.rejects(importCatalogRows({ connect: async () => client }, [newRow]), { code: "23505" });
  assert.equal(statements.at(-1), "ROLLBACK");
});
