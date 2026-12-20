BEGIN IMMEDIATE;
ALTER TABLE "Project" ADD COLUMN "code" TEXT NOT NULL DEFAULT '';
-- Compute initials once, processing projects in chronological order. Choose the first unused suffix.
CREATE TEMP TABLE stems (id TEXT PRIMARY KEY, stem TEXT NOT NULL);
WITH RECURSIVE parts(id,rest,word,initials,firstWord) AS (
 SELECT id, upper(title)||' ', '', '', '' FROM Project
 UNION ALL
 SELECT id,substr(rest,2),
 CASE WHEN substr(rest,1,1) GLOB '[A-Z0-9]' THEN word||substr(rest,1,1) ELSE '' END,
 initials||CASE WHEN word='' AND substr(rest,1,1) GLOB '[A-Z0-9]' THEN substr(rest,1,1) ELSE '' END,
 CASE WHEN firstWord='' AND word<>'' AND substr(rest,1,1) NOT GLOB '[A-Z0-9]' THEN word ELSE firstWord END
 FROM parts WHERE rest<>''
)
INSERT INTO stems SELECT id,CASE WHEN initials='' THEN 'PRJ' WHEN length(initials)=1 THEN substr(firstWord,1,4) ELSE substr(initials,1,6) END FROM parts WHERE rest='';
CREATE TEMP TABLE assign_codes (id TEXT, stem TEXT);
CREATE TEMP TRIGGER allocate_code AFTER INSERT ON assign_codes BEGIN
 UPDATE Project SET code=(
  WITH RECURSIVE candidates(n,code) AS (
   SELECT 1,NEW.stem UNION ALL SELECT n+1,NEW.stem||(n+1) FROM candidates
   WHERE EXISTS(SELECT 1 FROM Project p WHERE p.code=candidates.code)
  ) SELECT code FROM candidates ORDER BY n DESC LIMIT 1
 ) WHERE id=NEW.id;
END;
INSERT INTO assign_codes SELECT p.id,s.stem FROM Project p JOIN stems s ON s.id=p.id
 ORDER BY CASE WHEN typeof(p.createdAt)='text' THEN round((julianday(p.createdAt)-2440587.5)*86400000) ELSE p.createdAt END,p.id;
DROP TABLE assign_codes;
DROP TABLE stems;
CREATE UNIQUE INDEX Project_code_key ON Project(code);
CREATE TRIGGER project_code_valid BEFORE INSERT ON Project WHEN NEW.code='' OR NEW.code GLOB '*[^A-Z0-9]*'
 BEGIN SELECT RAISE(ABORT,'Invalid project code'); END;
CREATE TRIGGER project_code_fixed BEFORE UPDATE OF code ON Project WHEN NEW.code<>OLD.code
 BEGIN SELECT RAISE(ABORT,'Immutable project code'); END;

CREATE TABLE RecordSequence (
 projectId TEXT NOT NULL REFERENCES Project(id) ON DELETE CASCADE ON UPDATE CASCADE,
 kind TEXT NOT NULL, value INTEGER NOT NULL,
 PRIMARY KEY(projectId,kind)
);

ALTER TABLE "Requirement" ADD COLUMN number INTEGER NOT NULL DEFAULT 0;
WITH ranked AS (SELECT id,row_number() OVER(PARTITION BY projectId ORDER BY CASE WHEN typeof(createdAt)='text' THEN round((julianday(createdAt)-2440587.5)*86400000) ELSE createdAt END,id) AS n FROM "Requirement")
UPDATE "Requirement" SET number=(SELECT n FROM ranked WHERE ranked.id="Requirement".id);
CREATE UNIQUE INDEX "Requirement_projectId_number_key" ON "Requirement"(projectId,number);
INSERT INTO RecordSequence SELECT projectId,'REQ',max(number) FROM "Requirement" GROUP BY projectId;
CREATE TRIGGER Requirement_number_valid BEFORE INSERT ON "Requirement" WHEN NEW.number<1 OR typeof(NEW.number)<>'integer'
 BEGIN SELECT RAISE(ABORT,'Invalid reference'); END;
CREATE TRIGGER Requirement_number_fixed BEFORE UPDATE OF number,projectId ON "Requirement" WHEN NEW.number<>OLD.number OR NEW.projectId<>OLD.projectId
 BEGIN SELECT RAISE(ABORT,'Immutable reference'); END;

ALTER TABLE "TestSuite" ADD COLUMN number INTEGER NOT NULL DEFAULT 0;
WITH ranked AS (SELECT id,row_number() OVER(PARTITION BY projectId ORDER BY CASE WHEN typeof(createdAt)='text' THEN round((julianday(createdAt)-2440587.5)*86400000) ELSE createdAt END,id) AS n FROM "TestSuite")
UPDATE "TestSuite" SET number=(SELECT n FROM ranked WHERE ranked.id="TestSuite".id);
CREATE UNIQUE INDEX "TestSuite_projectId_number_key" ON "TestSuite"(projectId,number);
INSERT INTO RecordSequence SELECT projectId,'TS',max(number) FROM "TestSuite" GROUP BY projectId;
CREATE TRIGGER TestSuite_number_valid BEFORE INSERT ON "TestSuite" WHEN NEW.number<1 OR typeof(NEW.number)<>'integer'
 BEGIN SELECT RAISE(ABORT,'Invalid reference'); END;
CREATE TRIGGER TestSuite_number_fixed BEFORE UPDATE OF number,projectId ON "TestSuite" WHEN NEW.number<>OLD.number OR NEW.projectId<>OLD.projectId
 BEGIN SELECT RAISE(ABORT,'Immutable reference'); END;

ALTER TABLE "TestCase" ADD COLUMN number INTEGER NOT NULL DEFAULT 0;
WITH ranked AS (SELECT id,row_number() OVER(PARTITION BY projectId ORDER BY CASE WHEN typeof(createdAt)='text' THEN round((julianday(createdAt)-2440587.5)*86400000) ELSE createdAt END,id) AS n FROM "TestCase")
UPDATE "TestCase" SET number=(SELECT n FROM ranked WHERE ranked.id="TestCase".id);
CREATE UNIQUE INDEX "TestCase_projectId_number_key" ON "TestCase"(projectId,number);
INSERT INTO RecordSequence SELECT projectId,'TC',max(number) FROM "TestCase" GROUP BY projectId;
CREATE TRIGGER TestCase_number_valid BEFORE INSERT ON "TestCase" WHEN NEW.number<1 OR typeof(NEW.number)<>'integer'
 BEGIN SELECT RAISE(ABORT,'Invalid reference'); END;
CREATE TRIGGER TestCase_number_fixed BEFORE UPDATE OF number,projectId ON "TestCase" WHEN NEW.number<>OLD.number OR NEW.projectId<>OLD.projectId
 BEGIN SELECT RAISE(ABORT,'Immutable reference'); END;

ALTER TABLE "QAPlan" ADD COLUMN number INTEGER NOT NULL DEFAULT 0;
WITH ranked AS (SELECT id,row_number() OVER(PARTITION BY projectId ORDER BY id) AS n FROM "QAPlan")
UPDATE "QAPlan" SET number=(SELECT n FROM ranked WHERE ranked.id="QAPlan".id);
CREATE UNIQUE INDEX "QAPlan_projectId_number_key" ON "QAPlan"(projectId,number);
INSERT INTO RecordSequence SELECT projectId,'QP',max(number) FROM "QAPlan" GROUP BY projectId;
CREATE TRIGGER QAPlan_number_valid BEFORE INSERT ON "QAPlan" WHEN NEW.number<1 OR typeof(NEW.number)<>'integer'
 BEGIN SELECT RAISE(ABORT,'Invalid reference'); END;
CREATE TRIGGER QAPlan_number_fixed BEFORE UPDATE OF number,projectId ON "QAPlan" WHEN NEW.number<>OLD.number OR NEW.projectId<>OLD.projectId
 BEGIN SELECT RAISE(ABORT,'Immutable reference'); END;

ALTER TABLE "TestExecution" ADD COLUMN number INTEGER NOT NULL DEFAULT 0;
WITH ranked AS (SELECT id,row_number() OVER(PARTITION BY projectId ORDER BY CASE WHEN typeof(createdAt)='text' THEN round((julianday(createdAt)-2440587.5)*86400000) ELSE createdAt END,id) AS n FROM "TestExecution")
UPDATE "TestExecution" SET number=(SELECT n FROM ranked WHERE ranked.id="TestExecution".id);
CREATE UNIQUE INDEX "TestExecution_projectId_number_key" ON "TestExecution"(projectId,number);
INSERT INTO RecordSequence SELECT projectId,'EX',max(number) FROM "TestExecution" GROUP BY projectId;
CREATE TRIGGER TestExecution_number_valid BEFORE INSERT ON "TestExecution" WHEN NEW.number<1 OR typeof(NEW.number)<>'integer'
 BEGIN SELECT RAISE(ABORT,'Invalid reference'); END;
CREATE TRIGGER TestExecution_number_fixed BEFORE UPDATE OF number,projectId ON "TestExecution" WHEN NEW.number<>OLD.number OR NEW.projectId<>OLD.projectId
 BEGIN SELECT RAISE(ABORT,'Immutable reference'); END;

ALTER TABLE "Defect" ADD COLUMN number INTEGER NOT NULL DEFAULT 0;
WITH ranked AS (SELECT id,row_number() OVER(PARTITION BY projectId ORDER BY CASE WHEN typeof(createdAt)='text' THEN round((julianday(createdAt)-2440587.5)*86400000) ELSE createdAt END,id) AS n FROM "Defect")
UPDATE "Defect" SET number=(SELECT n FROM ranked WHERE ranked.id="Defect".id);
CREATE UNIQUE INDEX "Defect_projectId_number_key" ON "Defect"(projectId,number);
INSERT INTO RecordSequence SELECT projectId,'BUG',max(number) FROM "Defect" GROUP BY projectId;
CREATE TRIGGER Defect_number_valid BEFORE INSERT ON "Defect" WHEN NEW.number<1 OR typeof(NEW.number)<>'integer'
 BEGIN SELECT RAISE(ABORT,'Invalid reference'); END;
CREATE TRIGGER Defect_number_fixed BEFORE UPDATE OF number,projectId ON "Defect" WHEN NEW.number<>OLD.number OR NEW.projectId<>OLD.projectId
 BEGIN SELECT RAISE(ABORT,'Immutable reference'); END;
COMMIT;
