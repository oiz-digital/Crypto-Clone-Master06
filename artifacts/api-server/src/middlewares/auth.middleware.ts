import { Request, Response, NextFunction } from "express";
import { verifyAccessToken, extractBearerToken, getUserById, touchSession } from "../lib/auth";

export interface AuthRequest extends Request<Record<string, string>> {
  userId?: string;
  userRole?: string;
  sessionId?: string;
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: "Unauthorized", message: "No token provided" });
    return;
  }
  const payload = verifyAccessToken(token);
  if (!payload) {
    res.status(401).json({ error: "Unauthorized", message: "Invalid or expired token" });
    return;
  }
  req.userId = payload.sub;
  req.userRole = payload.role;
  req.sessionId = payload.sid;

  // Touch session activity (non-blocking)
  if (payload.sid) {
    touchSession(payload.sid).catch(() => {});
  }

  next();
}

export async function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  await requireAuth(req, res, async () => {
    if (req.userRole !== "admin" && req.userRole !== "superadmin") {
      res.status(403).json({ error: "Forbidden", message: "Admin access required" });
      return;
    }
    next();
  });
}

export function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req.headers.authorization);
  if (token) {
    const payload = verifyAccessToken(token);
    if (payload) {
      req.userId = payload.sub;
      req.userRole = payload.role;
      req.sessionId = payload.sid;
    }
  }
  next();
}
