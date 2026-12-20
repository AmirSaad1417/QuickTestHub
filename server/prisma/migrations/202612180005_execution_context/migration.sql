BEGIN IMMEDIATE;
ALTER TABLE "TestExecution" ADD COLUMN "buildVersion" TEXT;
ALTER TABLE "TestExecution" ADD COLUMN "environment" TEXT;
ALTER TABLE "TestExecution" ADD COLUMN "browserDevice" TEXT;
COMMIT;
