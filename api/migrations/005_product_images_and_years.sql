ALTER TABLE products
  ADD COLUMN IF NOT EXISTS year_from integer,
  ADD COLUMN IF NOT EXISTS year_to integer;

ALTER TABLE product_variants
  ADD COLUMN IF NOT EXISTS images jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_year_range_check') THEN
    ALTER TABLE products
      ADD CONSTRAINT products_year_range_check
      CHECK (
        (year_from IS NULL OR year_from BETWEEN 1900 AND 2100)
        AND (year_to IS NULL OR year_to BETWEEN 1900 AND 2100)
        AND (year_from IS NULL OR year_to IS NULL OR year_from <= year_to)
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_variants_images_array_check') THEN
    ALTER TABLE product_variants
      ADD CONSTRAINT product_variants_images_array_check
      CHECK (jsonb_typeof(images) = 'array');
  END IF;
END $$;

UPDATE product_variants
SET images = jsonb_build_array(image)
WHERE image <> ''
  AND images = '[]'::jsonb;
