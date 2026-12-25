-- CreateTable
CREATE TABLE "OutreachSettings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "senderName" TEXT NOT NULL DEFAULT '',
    "businessName" TEXT NOT NULL DEFAULT '',
    "portfolioUrl" TEXT NOT NULL DEFAULT '',
    "senderEmail" TEXT NOT NULL DEFAULT '',
    "replyToEmail" TEXT NOT NULL DEFAULT '',
    "defaultOffer" TEXT NOT NULL DEFAULT 'Custom responsive website design to help turn local Google searches into booked customers.',
    "signature" TEXT NOT NULL DEFAULT '',
    "unsubscribeText" TEXT NOT NULL DEFAULT 'Reply STOP or unsubscribe if you prefer not to receive future emails.',
    "encryptedGooglePlacesKey" TEXT,
    "googleKeyIv" TEXT,
    "googleKeyTag" TEXT,
    "googleKeyLastFour" TEXT,
    "emailProvider" TEXT NOT NULL DEFAULT 'none',
    "encryptedResendKey" TEXT,
    "resendKeyIv" TEXT,
    "resendKeyTag" TEXT,
    "resendKeyLastFour" TEXT,
    "smtpHost" TEXT NOT NULL DEFAULT '',
    "smtpPort" INTEGER NOT NULL DEFAULT 587,
    "smtpSecure" BOOLEAN NOT NULL DEFAULT false,
    "smtpUser" TEXT NOT NULL DEFAULT '',
    "encryptedSmtpPass" TEXT,
    "smtpPassIv" TEXT,
    "smtpPassTag" TEXT,
    "smtpPassLastFour" TEXT,
    "whatsappPhoneNumberId" TEXT NOT NULL DEFAULT '',
    "whatsappTemplateName" TEXT NOT NULL DEFAULT '',
    "whatsappTemplateLang" TEXT NOT NULL DEFAULT 'en_US',
    "encryptedWhatsappToken" TEXT,
    "whatsappTokenIv" TEXT,
    "whatsappTokenTag" TEXT,
    "whatsappTokenLastFour" TEXT,
    "dailyEmailCap" INTEGER NOT NULL DEFAULT 25,
    "dailyWhatsappCap" INTEGER NOT NULL DEFAULT 20,
    "minDelaySeconds" INTEGER NOT NULL DEFAULT 15,
    "outreachEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "OutreachSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserSettings" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Lead" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "googlePlaceId" TEXT,
    "businessName" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "websiteUrl" TEXT NOT NULL DEFAULT '',
    "hasWebsite" BOOLEAN NOT NULL DEFAULT false,
    "rating" REAL,
    "reviewCount" INTEGER,
    "googleMapsUrl" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'new',
    "priorityScore" INTEGER NOT NULL DEFAULT 50,
    "notes" TEXT NOT NULL DEFAULT '',
    "optedOut" BOOLEAN NOT NULL DEFAULT false,
    "optedOutAt" DATETIME,
    "lastContactedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Lead_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserSettings" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "OutreachMessage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "subject" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "sequenceStep" INTEGER NOT NULL DEFAULT 1,
    "approvedAt" DATETIME,
    "sentAt" DATETIME,
    "providerMessageId" TEXT,
    "error" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "OutreachMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserSettings" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OutreachMessage_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LeadSearchLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "onlyNoWebsite" BOOLEAN NOT NULL DEFAULT false,
    "resultsCount" INTEGER NOT NULL DEFAULT 0,
    "newLeadsAdded" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LeadSearchLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserSettings" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "OutreachSettings_userId_key" ON "OutreachSettings"("userId");

-- CreateIndex
CREATE INDEX "Lead_userId_status_priorityScore_idx" ON "Lead"("userId", "status", "priorityScore");

-- CreateIndex
CREATE INDEX "Lead_userId_hasWebsite_idx" ON "Lead"("userId", "hasWebsite");

-- CreateIndex
CREATE UNIQUE INDEX "Lead_userId_googlePlaceId_key" ON "Lead"("userId", "googlePlaceId");

-- CreateIndex
CREATE INDEX "OutreachMessage_userId_status_channel_idx" ON "OutreachMessage"("userId", "status", "channel");

-- CreateIndex
CREATE INDEX "OutreachMessage_leadId_createdAt_idx" ON "OutreachMessage"("leadId", "createdAt");

-- CreateIndex
CREATE INDEX "LeadSearchLog_userId_createdAt_idx" ON "LeadSearchLog"("userId", "createdAt");
