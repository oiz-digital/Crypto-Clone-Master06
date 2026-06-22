import { db } from "@workspace/db";
import { exchangeSettingsTable, passwordHistoryTable } from "@workspace/db/schema";
import { eq, desc } from "drizzle-orm";
import crypto from "crypto";

const COMMON_PASSWORDS = new Set([
  "password", "123456", "12345678", "qwerty", "abc123", "monkey", "1234567",
  "letmein", "trustno1", "dragon", "baseball", "iloveyou", "master", "sunshine",
  "ashley", "bailey", "passw0rd", "shadow", "123123", "654321", "superman",
  "qazwsx", "michael", "football", "password1", "password123", "welcome",
  "hello", "charlie", "donald", "qwerty123", "123qwe", "admin", "login",
]);

interface PasswordPolicy {
  minLength: number;
  maxLength: number;
  requireUppercase: boolean;
  requireLowercase: boolean;
  requireNumber: boolean;
  requireSpecialChar: boolean;
  passwordExpiryDays: number;
  preventPasswordReuse: number;
  preventCommonPasswords: boolean;
}

let cachedPolicy: PasswordPolicy | null = null;
let policyExpiresAt = 0;

export async function getPasswordPolicy(): Promise<PasswordPolicy> {
  if (cachedPolicy && Date.now() < policyExpiresAt) return cachedPolicy;
  try {
    const [settings] = await db.select({ passwordPolicy: exchangeSettingsTable.passwordPolicy }).from(exchangeSettingsTable).limit(1);
    if (settings?.passwordPolicy) {
      cachedPolicy = settings.passwordPolicy as PasswordPolicy;
      policyExpiresAt = Date.now() + 60 * 1000; // cache 1 min
      return cachedPolicy;
    }
  } catch { /* ignore */ }
  return {
    minLength: 8,
    maxLength: 128,
    requireUppercase: true,
    requireLowercase: true,
    requireNumber: true,
    requireSpecialChar: false,
    passwordExpiryDays: 0,
    preventPasswordReuse: 5,
    preventCommonPasswords: true,
  };
}

export function invalidatePolicyCache() {
  cachedPolicy = null;
  policyExpiresAt = 0;
}

export async function validatePassword(password: string): Promise<{ valid: boolean; errors: string[] }> {
  const policy = await getPasswordPolicy();
  const errors: string[] = [];

  if (password.length < policy.minLength)
    errors.push(`Password must be at least ${policy.minLength} characters`);
  if (password.length > policy.maxLength)
    errors.push(`Password must be no more than ${policy.maxLength} characters`);
  if (policy.requireUppercase && !/[A-Z]/.test(password))
    errors.push("Password must contain at least one uppercase letter");
  if (policy.requireLowercase && !/[a-z]/.test(password))
    errors.push("Password must contain at least one lowercase letter");
  if (policy.requireNumber && !/[0-9]/.test(password))
    errors.push("Password must contain at least one number");
  if (policy.requireSpecialChar && !/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password))
    errors.push("Password must contain at least one special character");
  if (policy.preventCommonPasswords && COMMON_PASSWORDS.has(password.toLowerCase()))
    errors.push("Password is too common. Please choose a stronger password");

  return { valid: errors.length === 0, errors };
}

export async function checkPasswordHistory(userId: string, newPasswordHash: string, plainPassword: string): Promise<boolean> {
  const policy = await getPasswordPolicy();
  if (policy.preventPasswordReuse <= 0) return true;

  const history = await db.select({ passwordHash: passwordHistoryTable.passwordHash })
    .from(passwordHistoryTable)
    .where(eq(passwordHistoryTable.userId, userId))
    .orderBy(desc(passwordHistoryTable.createdAt))
    .limit(policy.preventPasswordReuse);

  for (const h of history) {
    try {
      const [salt, hash] = h.passwordHash.split(":");
      if (!salt || !hash) continue;
      const derived = crypto.scryptSync(plainPassword, salt, 64).toString("hex");
      if (crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(derived, "hex"))) {
        return false; // password was used before
      }
    } catch { /* ignore */ }
  }
  return true; // password is fresh
}

export async function savePasswordHistory(userId: string, passwordHash: string): Promise<void> {
  try {
    const policy = await getPasswordPolicy();
    await db.insert(passwordHistoryTable).values({ userId, passwordHash });
    // Cleanup old entries beyond the limit
    if (policy.preventPasswordReuse > 0) {
      const history = await db.select({ id: passwordHistoryTable.id })
        .from(passwordHistoryTable)
        .where(eq(passwordHistoryTable.userId, userId))
        .orderBy(desc(passwordHistoryTable.createdAt));
      if (history.length > policy.preventPasswordReuse * 2) {
        const toDelete = history.slice(policy.preventPasswordReuse * 2);
        for (const h of toDelete) {
          await db.delete(passwordHistoryTable).where(eq(passwordHistoryTable.id, h.id));
        }
      }
    }
  } catch { /* non-critical */ }
}

export async function isPasswordExpired(userId: string, lastPasswordChangedAt: Date | null): Promise<boolean> {
  const policy = await getPasswordPolicy();
  if (policy.passwordExpiryDays <= 0) return false;
  if (!lastPasswordChangedAt) return true;
  const days = (Date.now() - lastPasswordChangedAt.getTime()) / (1000 * 60 * 60 * 24);
  return days > policy.passwordExpiryDays;
}
