-- CreateEnum
CREATE TYPE "PortalAccountStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'DEACTIVATED');

-- CreateEnum
CREATE TYPE "PortalSupportCategory" AS ENUM ('GENERAL', 'ORDER', 'APPOINTMENT', 'PRESCRIPTION', 'BILLING', 'COMPLAINT', 'OTHER');

-- CreateEnum
CREATE TYPE "PortalSupportStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "PortalSenderType" AS ENUM ('CUSTOMER', 'STAFF');

-- CreateTable
CREATE TABLE "customer_portal_accounts" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "normalized_email" VARCHAR(320) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "full_name" VARCHAR(180) NOT NULL,
    "phone" VARCHAR(30),
    "email_verified_at" TIMESTAMPTZ(6),
    "email_verify_token_hash" VARCHAR(128),
    "password_reset_token_hash" VARCHAR(128),
    "password_reset_expires_at" TIMESTAMPTZ(6),
    "status" "PortalAccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "last_login_at" TIMESTAMPTZ(6),
    "last_login_ip" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_portal_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_portal_links" (
    "id" UUID NOT NULL,
    "portal_account_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "is_verified" BOOLEAN NOT NULL DEFAULT true,
    "linked_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "customer_portal_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_portal_sessions" (
    "id" UUID NOT NULL,
    "portal_account_id" UUID NOT NULL,
    "active_organization_id" UUID,
    "refresh_token_hash" VARCHAR(128) NOT NULL,
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(512),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_portal_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_portal_invitations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "invited_by_id" UUID,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "accepted_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_portal_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_portal_support_tickets" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "portal_account_id" UUID NOT NULL,
    "ticket_number" VARCHAR(40) NOT NULL,
    "category" "PortalSupportCategory" NOT NULL DEFAULT 'GENERAL',
    "status" "PortalSupportStatus" NOT NULL DEFAULT 'OPEN',
    "subject" VARCHAR(200) NOT NULL,
    "order_id" UUID,
    "appointment_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_portal_support_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_portal_support_messages" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "sender_type" "PortalSenderType" NOT NULL,
    "sender_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_portal_support_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customer_portal_accounts_email_key" ON "customer_portal_accounts"("email");

-- CreateIndex
CREATE UNIQUE INDEX "customer_portal_accounts_normalized_email_key" ON "customer_portal_accounts"("normalized_email");

-- CreateIndex
CREATE INDEX "customer_portal_accounts_status_idx" ON "customer_portal_accounts"("status");

-- CreateIndex
CREATE INDEX "customer_portal_links_portal_account_id_revoked_at_idx" ON "customer_portal_links"("portal_account_id", "revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "customer_portal_links_portal_account_id_organization_id_key" ON "customer_portal_links"("portal_account_id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_portal_links_organization_id_customer_id_key" ON "customer_portal_links"("organization_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_portal_sessions_refresh_token_hash_key" ON "customer_portal_sessions"("refresh_token_hash");

-- CreateIndex
CREATE INDEX "customer_portal_sessions_portal_account_id_revoked_at_idx" ON "customer_portal_sessions"("portal_account_id", "revoked_at");

-- CreateIndex
CREATE INDEX "customer_portal_sessions_expires_at_idx" ON "customer_portal_sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "customer_portal_invitations_token_hash_key" ON "customer_portal_invitations"("token_hash");

-- CreateIndex
CREATE INDEX "customer_portal_invitations_organization_id_customer_id_idx" ON "customer_portal_invitations"("organization_id", "customer_id");

-- CreateIndex
CREATE INDEX "customer_portal_support_tickets_organization_id_customer_id_idx" ON "customer_portal_support_tickets"("organization_id", "customer_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "customer_portal_support_tickets_organization_id_ticket_numb_key" ON "customer_portal_support_tickets"("organization_id", "ticket_number");

-- CreateIndex
CREATE INDEX "customer_portal_support_messages_ticket_id_created_at_idx" ON "customer_portal_support_messages"("ticket_id", "created_at");

-- AddForeignKey
ALTER TABLE "customer_portal_links" ADD CONSTRAINT "customer_portal_links_portal_account_id_fkey" FOREIGN KEY ("portal_account_id") REFERENCES "customer_portal_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_portal_links" ADD CONSTRAINT "customer_portal_links_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_portal_links" ADD CONSTRAINT "customer_portal_links_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_portal_sessions" ADD CONSTRAINT "customer_portal_sessions_portal_account_id_fkey" FOREIGN KEY ("portal_account_id") REFERENCES "customer_portal_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_portal_invitations" ADD CONSTRAINT "customer_portal_invitations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_portal_invitations" ADD CONSTRAINT "customer_portal_invitations_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_portal_support_tickets" ADD CONSTRAINT "customer_portal_support_tickets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_portal_support_tickets" ADD CONSTRAINT "customer_portal_support_tickets_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_portal_support_tickets" ADD CONSTRAINT "customer_portal_support_tickets_portal_account_id_fkey" FOREIGN KEY ("portal_account_id") REFERENCES "customer_portal_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_portal_support_messages" ADD CONSTRAINT "customer_portal_support_messages_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "customer_portal_support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

