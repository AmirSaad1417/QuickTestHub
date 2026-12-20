BEGIN IMMEDIATE;
ALTER TABLE "Defect" ADD COLUMN "resolution" TEXT CHECK ("resolution" IN ('Fixed','Duplicate','Not a Bug','Cannot Reproduce','Won''t Fix'));
ALTER TABLE "Defect" ADD COLUMN "duplicateOfId" TEXT REFERENCES "Defect"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Defect" ADD COLUMN "resolvedBy" TEXT;
ALTER TABLE "Defect" ADD COLUMN "reviewedBy" TEXT;
CREATE INDEX "Defect_duplicateOfId_idx" ON "Defect"("duplicateOfId");

-- Active originals are protected by the FK. Reopened cycles retain their original in JSON.
CREATE TRIGGER "Defect_preserve_duplicate_history" BEFORE DELETE ON "Defect"
WHEN EXISTS (SELECT 1 FROM "Defect" d, json_each(COALESCE(d.history,'[]')) cycle
 WHERE d.projectId=OLD.projectId AND json_extract(cycle.value,'$.duplicateOfId')=OLD.id)
BEGIN
 SELECT RAISE(ABORT,'Original defect is referenced by resolution history');
END;
COMMIT;
