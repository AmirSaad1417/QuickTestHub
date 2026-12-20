-- CreateTable
CREATE TABLE "QAPlan" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Draft',
    "objectives" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "exclusions" TEXT NOT NULL,
    "strategy" TEXT NOT NULL,
    "entryCriteria" TEXT NOT NULL,
    "exitCriteria" TEXT NOT NULL,
    "risks" TEXT NOT NULL,
    "startDate" TEXT,
    "endDate" TEXT,
    CONSTRAINT "QAPlan_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "_QAPlanToTestSuite" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,
    CONSTRAINT "_QAPlanToTestSuite_A_fkey" FOREIGN KEY ("A") REFERENCES "QAPlan" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "_QAPlanToTestSuite_B_fkey" FOREIGN KEY ("B") REFERENCES "TestSuite" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "QAPlan_projectId_status_idx" ON "QAPlan"("projectId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "_QAPlanToTestSuite_AB_unique" ON "_QAPlanToTestSuite"("A", "B");

-- CreateIndex
CREATE INDEX "_QAPlanToTestSuite_B_index" ON "_QAPlanToTestSuite"("B");
