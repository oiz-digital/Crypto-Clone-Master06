import { Router, Response } from "express";
import { db } from "@workspace/db";
import { kycTable, usersTable, securityEventsTable, auditLogsTable } from "@workspace/db/schema";
import { eq, desc, and, sql } from "drizzle-orm";
import { AuthRequest, requireAuth, requireAdmin } from "../middlewares/auth.middleware";

const router = Router();

// GET /api/v1/kyc/status
router.get("/status", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const [kyc] = await db.select().from(kycTable).where(eq(kycTable.userId, req.userId!)).limit(1);
  if (!kyc) {
    res.json({ status: "none", level: "none", completionPercent: 0 });
    return;
  }
  res.json({
    id: kyc.id,
    status: kyc.status,
    level: kyc.level,
    submittedAt: kyc.submittedAt,
    reviewedAt: kyc.reviewedAt,
    rejectionReason: kyc.rejectionReason,
    completionPercent: computeKycCompletion(kyc),
  });
});

// GET /api/v1/kyc/data
router.get("/data", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const [kyc] = await db.select().from(kycTable).where(eq(kycTable.userId, req.userId!)).limit(1);
  if (!kyc) { res.json(null); return; }
  res.json({
    id: kyc.id,
    firstName: kyc.firstName,
    lastName: kyc.lastName,
    dateOfBirth: kyc.dateOfBirth,
    nationality: kyc.nationality,
    gender: kyc.gender,
    addressLine1: kyc.addressLine1,
    addressLine2: kyc.addressLine2,
    city: kyc.city,
    state: kyc.state,
    postalCode: kyc.postalCode,
    country: kyc.country,
    documentType: kyc.documentType,
    documentNumber: kyc.documentNumber,
    documentFrontUrl: kyc.documentFrontUrl,
    documentBackUrl: kyc.documentBackUrl,
    selfieUrl: kyc.selfieUrl,
    status: kyc.status,
    level: kyc.level,
    submittedAt: kyc.submittedAt,
    rejectionReason: kyc.rejectionReason,
  });
});

// PUT /api/v1/kyc/personal
router.put("/personal", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const { firstName, lastName, dateOfBirth, nationality, gender } = req.body;

  const [existing] = await db.select().from(kycTable).where(eq(kycTable.userId, req.userId!)).limit(1);
  if (existing && (existing.status === "approved" || existing.status === "pending")) {
    res.status(400).json({ error: "Cannot modify", message: `KYC is ${existing.status}. Cannot modify.` }); return;
  }

  const updates = { firstName, lastName, dateOfBirth, nationality, gender, updatedAt: new Date() };
  let kyc;
  if (existing) {
    [kyc] = await db.update(kycTable).set(updates).where(eq(kycTable.userId, req.userId!)).returning();
  } else {
    [kyc] = await db.insert(kycTable).values({ userId: req.userId!, ...updates }).returning();
  }
  res.json({ message: "Personal information saved", id: kyc.id });
});

// PUT /api/v1/kyc/address
router.put("/address", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const { addressLine1, addressLine2, city, state, postalCode, country } = req.body;

  const [existing] = await db.select().from(kycTable).where(eq(kycTable.userId, req.userId!)).limit(1);
  if (existing && (existing.status === "approved" || existing.status === "pending")) {
    res.status(400).json({ error: "Cannot modify", message: `KYC is ${existing.status}. Cannot modify.` }); return;
  }

  const updates = { addressLine1, addressLine2, city, state, postalCode, country, updatedAt: new Date() };
  let kyc;
  if (existing) {
    [kyc] = await db.update(kycTable).set(updates).where(eq(kycTable.userId, req.userId!)).returning();
  } else {
    [kyc] = await db.insert(kycTable).values({ userId: req.userId!, ...updates }).returning();
  }
  res.json({ message: "Address saved", id: kyc.id });
});

// PUT /api/v1/kyc/documents
router.put("/documents", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const { documentType, documentNumber, documentFrontUrl, documentBackUrl, selfieUrl } = req.body;

  const [existing] = await db.select().from(kycTable).where(eq(kycTable.userId, req.userId!)).limit(1);
  if (existing && (existing.status === "approved" || existing.status === "pending")) {
    res.status(400).json({ error: "Cannot modify", message: `KYC is ${existing.status}. Cannot modify.` }); return;
  }

  const validDocTypes = ["passport", "national_id", "driving_license", "pan", "aadhaar"];
  if (documentType && !validDocTypes.includes(documentType)) {
    res.status(400).json({ error: "Validation error", message: `documentType must be one of: ${validDocTypes.join(", ")}` }); return;
  }

  const updates = { documentType, documentNumber, documentFrontUrl, documentBackUrl, selfieUrl, updatedAt: new Date() };
  let kyc;
  if (existing) {
    [kyc] = await db.update(kycTable).set(updates).where(eq(kycTable.userId, req.userId!)).returning();
  } else {
    [kyc] = await db.insert(kycTable).values({ userId: req.userId!, ...updates }).returning();
  }
  res.json({ message: "Documents saved", id: kyc.id });
});

// POST /api/v1/kyc/submit
router.post("/submit", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const [kyc] = await db.select().from(kycTable).where(eq(kycTable.userId, req.userId!)).limit(1);
  if (!kyc) { res.status(400).json({ error: "No KYC data", message: "Please fill in your personal information first" }); return; }

  if (kyc.status === "approved") { res.status(400).json({ error: "Already approved", message: "Your KYC is already approved" }); return; }
  if (kyc.status === "pending") { res.status(400).json({ error: "Already pending", message: "Your KYC is already under review" }); return; }

  const missing: string[] = [];
  if (!kyc.firstName || !kyc.lastName || !kyc.dateOfBirth) missing.push("Personal information");
  if (!kyc.addressLine1 || !kyc.city || !kyc.country) missing.push("Address");
  if (!kyc.documentType || !kyc.documentFrontUrl) missing.push("Document upload");
  if (!kyc.selfieUrl) missing.push("Selfie");

  if (missing.length > 0) {
    res.status(400).json({ error: "Incomplete", message: `Missing: ${missing.join(", ")}` }); return;
  }

  await db.update(kycTable).set({
    status: "pending",
    submittedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(kycTable.userId, req.userId!));

  await db.update(usersTable).set({ kycStatus: "pending" }).where(eq(usersTable.id, req.userId!));

  try {
    await db.insert(securityEventsTable).values({
      userId: req.userId,
      eventType: "kyc_submitted",
      description: "KYC application submitted for review",
      ipAddress: req.ip ?? null,
      severity: "info",
    });
  } catch { /* ignore */ }

  res.json({ message: "KYC submitted successfully. Review may take 1-3 business days." });
});

// ─── Admin KYC Routes ─────────────────────────────────────────────────────────

// GET /api/v1/kyc/admin/list
router.get("/admin/list", requireAdmin as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const status = req.query.status as string;

  const where = status ? eq(kycTable.status, status as any) : undefined;
  const kycs = await db.select({
    kyc: kycTable,
    userEmail: usersTable.email,
    userFirstName: usersTable.firstName,
    userLastName: usersTable.lastName,
  }).from(kycTable)
    .leftJoin(usersTable, eq(kycTable.userId, usersTable.id))
    .where(where)
    .orderBy(desc(kycTable.submittedAt))
    .limit(limit).offset(offset);

  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(kycTable).where(where);

  res.json({
    data: kycs.map(k => ({
      id: k.kyc.id,
      userId: k.kyc.userId,
      email: k.userEmail,
      name: `${k.userFirstName ?? ""} ${k.userLastName ?? ""}`.trim(),
      documentType: k.kyc.documentType,
      status: k.kyc.status,
      level: k.kyc.level,
      submittedAt: k.kyc.submittedAt,
      reviewedAt: k.kyc.reviewedAt,
    })),
    total: count,
  });
});

// PATCH /api/v1/kyc/admin/:kycId
router.patch("/admin/:kycId", requireAdmin as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const { status, level, rejectionReason, adminNotes } = req.body;
  const validStatuses = ["approved", "rejected", "pending"];
  if (!status || !validStatuses.includes(status)) {
    res.status(400).json({ error: "Validation error", message: `status must be one of: ${validStatuses.join(", ")}` }); return;
  }

  const [kyc] = await db.select().from(kycTable).where(eq(kycTable.id, req.params.kycId)).limit(1);
  if (!kyc) { res.status(404).json({ error: "Not found" }); return; }

  const [updated] = await db.update(kycTable).set({
    status,
    level: level ?? (status === "approved" ? "basic" : kyc.level),
    rejectionReason: status === "rejected" ? rejectionReason : null,
    adminNotes,
    reviewedAt: new Date(),
    reviewedById: req.userId!,
    updatedAt: new Date(),
  }).where(eq(kycTable.id, req.params.kycId)).returning();

  await db.update(usersTable).set({
    kycStatus: status as any,
    kycLevel: updated.level as any,
  }).where(eq(usersTable.id, kyc.userId));

  try {
    await db.insert(auditLogsTable).values({
      userId: req.userId,
      action: `kyc_${status}`,
      entity: "kyc",
      entityId: kyc.id as any,
      meta: JSON.stringify({ rejectionReason, level }),
      ipAddress: req.ip ?? null,
    });
  } catch { /* ignore */ }

  res.json({ message: `KYC ${status}`, id: updated.id, status: updated.status });
});

function computeKycCompletion(kyc: typeof kycTable.$inferSelect): number {
  let total = 0;
  const checks = [
    kyc.firstName, kyc.lastName, kyc.dateOfBirth, kyc.nationality,
    kyc.addressLine1, kyc.city, kyc.country, kyc.postalCode,
    kyc.documentType, kyc.documentNumber, kyc.documentFrontUrl, kyc.selfieUrl,
  ];
  for (const c of checks) if (c) total++;
  return Math.round((total / checks.length) * 100);
}

export default router;
