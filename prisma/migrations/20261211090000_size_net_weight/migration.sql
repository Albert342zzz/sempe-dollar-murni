-- Real net weight of a size when it differs from its label (e.g. a "800gr" box
-- filled with 700 g). NULL means the weight in the label is used.
ALTER TABLE "Size" ADD COLUMN "netGrams" INTEGER;
