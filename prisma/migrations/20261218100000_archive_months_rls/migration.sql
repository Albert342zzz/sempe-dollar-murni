-- Same as every other table: no access through the public (anon) Data API.
-- The archive holds real monthly totals once imported, personal costs included.
ALTER TABLE "ArchiveMonth" ENABLE ROW LEVEL SECURITY;
