BEGIN IMMEDIATE;
ALTER TABLE "TestCase" ADD COLUMN "preconditions" TEXT;
ALTER TABLE "TestExecution" ADD COLUMN "preconditions" TEXT;
COMMIT;
