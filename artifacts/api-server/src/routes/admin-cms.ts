/**
 * Admin: CMS Content Management
 * Banners, popups, notices, blog, FAQ, terms, privacy, risk disclosure, footer, social links.
 */
import { Router, Response } from "express";
import { db } from "@workspace/db";
import { cmsContentTable, auditLogsTable } from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";
import { AuthRequest, requireAdmin } from "../middlewares/auth.middleware";

const router = Router();
router.use(requireAdmin as any);

const VALID_TYPES = [
  "banner", "popup", "notice", "blog", "faq",
  "terms", "privacy", "risk_disclosure", "footer", "social_links",
] as const;

async function logAudit(p: { userId?: string; action: string; entityId?: string; before?: object; after?: object; ip?: string }) {
  await db.insert(auditLogsTable).values({
    userId: p.userId, action: p.action, entity: "cms_content", entityId: p.entityId as any,
    before: p.before as any, after: p.after as any, ipAddress: p.ip, severity: "info",
  }).catch(() => {});
}

// GET /api/v1/admin/cms — list all content entries (optionally filtered by type/locale)
router.get("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const type = req.query.type as string;
  const locale = (req.query.locale as string) || "en";
  const where: any[] = [];
  if (type) where.push(eq(cmsContentTable.type, type));
  where.push(eq(cmsContentTable.locale, locale));
  const rows = await db.select().from(cmsContentTable)
    .where(and(...where))
    .orderBy(cmsContentTable.type, cmsContentTable.sortOrder);
  res.json(rows);
});

// GET /api/v1/admin/cms/:id — single content item
router.get("/:id", async (req: AuthRequest, res: Response): Promise<void> => {
  const [row] = await db.select().from(cmsContentTable).where(eq(cmsContentTable.id, req.params.id)).limit(1);
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  res.json(row);
});

// POST /api/v1/admin/cms — create new content entry
router.post("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const { type, key, title, content, locale = "en", isActive = true, sortOrder = 0, publishedAt, expiresAt } = req.body;
  if (!type || !key) { res.status(400).json({ error: "type and key are required" }); return; }
  if (!VALID_TYPES.includes(type)) {
    res.status(400).json({ error: `type must be one of: ${VALID_TYPES.join(", ")}` }); return;
  }
  const [row] = await db.insert(cmsContentTable).values({
    type, key, title, content, locale, isActive, sortOrder,
    publishedAt: publishedAt ? new Date(publishedAt) : undefined,
    expiresAt: expiresAt ? new Date(expiresAt) : undefined,
    createdBy: req.userId as any,
    updatedBy: req.userId as any,
  }).returning();
  await logAudit({ userId: req.userId, action: "cms_created", entityId: row!.id, after: row as any, ip: req.ip ?? undefined });
  res.status(201).json(row);
});

// PATCH /api/v1/admin/cms/:id — update content
router.patch("/:id", async (req: AuthRequest, res: Response): Promise<void> => {
  const [existing] = await db.select().from(cmsContentTable).where(eq(cmsContentTable.id, req.params.id)).limit(1);
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }

  const { title, content, isActive, sortOrder, publishedAt, expiresAt } = req.body;
  const updates: Record<string, any> = { updatedAt: new Date(), updatedBy: req.userId };
  if (title !== undefined) updates.title = title;
  if (content !== undefined) updates.content = content;
  if (isActive !== undefined) updates.isActive = isActive;
  if (sortOrder !== undefined) updates.sortOrder = sortOrder;
  if (publishedAt !== undefined) updates.publishedAt = new Date(publishedAt);
  if (expiresAt !== undefined) updates.expiresAt = expiresAt ? new Date(expiresAt) : null;

  const [updated] = await db.update(cmsContentTable).set(updates).where(eq(cmsContentTable.id, req.params.id)).returning();
  await logAudit({ userId: req.userId, action: "cms_updated", entityId: req.params.id, before: existing as any, after: updated as any, ip: req.ip ?? undefined });
  res.json(updated);
});

// PUT /api/v1/admin/cms/upsert — upsert by key (idempotent for known sections like terms, footer)
router.put("/upsert", async (req: AuthRequest, res: Response): Promise<void> => {
  const { type, key, title, content, locale = "en", isActive = true, sortOrder = 0 } = req.body;
  if (!type || !key) { res.status(400).json({ error: "type and key are required" }); return; }
  if (!VALID_TYPES.includes(type)) {
    res.status(400).json({ error: `type must be one of: ${VALID_TYPES.join(", ")}` }); return;
  }
  const values = { type, key, title, content, locale, isActive, sortOrder, updatedAt: new Date(), updatedBy: req.userId as any };
  const [row] = await db.insert(cmsContentTable)
    .values({ ...values, createdBy: req.userId as any })
    .onConflictDoUpdate({ target: cmsContentTable.key, set: values })
    .returning();
  await logAudit({ userId: req.userId, action: "cms_upserted", entityId: row!.id, after: row as any, ip: req.ip ?? undefined });
  res.json(row);
});

// DELETE /api/v1/admin/cms/:id — delete content
router.delete("/:id", async (req: AuthRequest, res: Response): Promise<void> => {
  const [existing] = await db.select().from(cmsContentTable).where(eq(cmsContentTable.id, req.params.id)).limit(1);
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  await db.delete(cmsContentTable).where(eq(cmsContentTable.id, req.params.id));
  await logAudit({ userId: req.userId, action: "cms_deleted", entityId: req.params.id, before: existing as any, ip: req.ip ?? undefined });
  res.json({ message: "Deleted" });
});

export default router;
