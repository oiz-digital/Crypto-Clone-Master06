import nodemailer from "nodemailer";
import { db } from "@workspace/db";
import { exchangeSettingsTable } from "@workspace/db/schema";
import { logger } from "./logger";

interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromName: string;
  fromEmail: string;
}

let cachedTransporter: nodemailer.Transporter | null = null;
let cachedSmtpConfig: SmtpConfig | null = null;
let cacheExpiresAt = 0;

async function getSmtpConfig(): Promise<SmtpConfig | null> {
  if (cachedSmtpConfig && Date.now() < cacheExpiresAt) return cachedSmtpConfig;
  try {
    const [settings] = await db.select({ smtpConfig: exchangeSettingsTable.smtpConfig }).from(exchangeSettingsTable).limit(1);
    if (settings?.smtpConfig) {
      cachedSmtpConfig = settings.smtpConfig as SmtpConfig;
      cacheExpiresAt = Date.now() + 5 * 60 * 1000; // cache 5 min
      return cachedSmtpConfig;
    }
  } catch { /* ignore */ }
  return null;
}

async function getTransporter(): Promise<nodemailer.Transporter | null> {
  const config = await getSmtpConfig();
  if (!config) return null;
  if (cachedTransporter && Date.now() < cacheExpiresAt) return cachedTransporter;
  cachedTransporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.password },
    tls: { rejectUnauthorized: false },
  });
  return cachedTransporter;
}

/** Generic test send — used by admin test-smtp route */
export async function sendTestEmail(opts: { to: string; subject: string; html: string }): Promise<{ accepted: string[] }> {
  const transporter = await getTransporter();
  const config = await getSmtpConfig();
  if (!transporter || !config) throw new Error("SMTP not configured");
  const info = await transporter.sendMail({
    from: `"${config.fromName}" <${config.fromEmail}>`,
    to: opts.to, subject: opts.subject, html: opts.html,
  });
  return { accepted: (info.accepted ?? []).map(String) };
}

export function invalidateSmtpCache() {
  cachedTransporter = null;
  cachedSmtpConfig = null;
  cacheExpiresAt = 0;
}

function emailBase(content: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>Zebvix Exchange</title>
<style>
  body { margin:0; padding:0; background:#0a0a0f; font-family:'Inter',Arial,sans-serif; color:#e2e8f0; }
  .wrapper { max-width:560px; margin:40px auto; }
  .header { background:linear-gradient(135deg,#1a1a2e 0%,#16213e 100%); border-radius:12px 12px 0 0; padding:32px 40px; border-bottom:1px solid #2563eb22; }
  .logo { font-size:22px; font-weight:900; color:#3b82f6; letter-spacing:-0.5px; }
  .logo span { color:#fff; }
  .body { background:#111827; border-radius:0 0 12px 12px; padding:32px 40px; }
  .title { font-size:20px; font-weight:700; color:#f1f5f9; margin:0 0 12px; }
  .text { font-size:14px; color:#94a3b8; line-height:1.7; margin:0 0 20px; }
  .otp-box { background:#1e293b; border:1px solid #3b82f633; border-radius:10px; padding:20px; text-align:center; margin:24px 0; }
  .otp { font-size:36px; font-weight:900; color:#3b82f6; letter-spacing:12px; font-family:'Courier New',monospace; }
  .otp-label { font-size:11px; color:#64748b; margin-top:6px; text-transform:uppercase; letter-spacing:1px; }
  .btn { display:inline-block; background:linear-gradient(135deg,#2563eb,#3b82f6); color:#fff!important; text-decoration:none; padding:14px 32px; border-radius:8px; font-weight:700; font-size:14px; margin:16px 0; }
  .divider { border:none; border-top:1px solid #1e293b; margin:24px 0; }
  .footer { text-align:center; padding:20px 40px; font-size:11px; color:#475569; }
  .badge { display:inline-block; background:#0f172a; border:1px solid #1e293b; border-radius:6px; padding:4px 10px; font-size:11px; font-family:monospace; color:#64748b; word-break:break-all; }
  .warn { background:#431407; border:1px solid #92400e44; border-radius:8px; padding:12px 16px; font-size:12px; color:#fbbf24; margin:16px 0; }
</style>
</head>
<body>
<div class="wrapper">
  <div class="header">
    <div class="logo">ZEB<span>VIX</span></div>
  </div>
  <div class="body">${content}</div>
  <div class="footer">
    &copy; ${new Date().getFullYear()} Zebvix Exchange. All rights reserved.<br/>
    This is an automated message. Do not reply.
  </div>
</div>
</body>
</html>`;
}

async function sendEmail(to: string, subject: string, html: string): Promise<boolean> {
  const transporter = await getTransporter();
  const config = await getSmtpConfig();
  if (!transporter || !config) {
    logger.warn({ to, subject }, "SMTP not configured — skipping email");
    return false;
  }
  try {
    await transporter.sendMail({
      from: `"${config.fromName}" <${config.fromEmail}>`,
      to,
      subject,
      html,
    });
    logger.info({ to, subject }, "Email sent");
    return true;
  } catch (err) {
    logger.error({ err, to, subject }, "Failed to send email");
    return false;
  }
}

export async function sendEmailVerification(to: string, name: string, token: string, baseUrl: string): Promise<boolean> {
  const link = `${baseUrl}/verify-email?token=${token}`;
  const html = emailBase(`
    <p class="title">Verify Your Email Address</p>
    <p class="text">Hi ${name}, welcome to Zebvix Exchange! Please verify your email address to activate your account and access all features.</p>
    <div style="text-align:center;margin:24px 0">
      <a href="${link}" class="btn">Verify Email Address</a>
    </div>
    <p class="text" style="font-size:12px;color:#64748b">Or copy this link:<br/><span class="badge">${link}</span></p>
    <hr class="divider"/>
    <p class="warn">⚠️ This link expires in 24 hours. If you did not create a Zebvix account, please ignore this email.</p>
  `);
  return sendEmail(to, "Verify your Zebvix email address", html);
}

export async function sendPasswordReset(to: string, name: string, token: string, baseUrl: string): Promise<boolean> {
  const link = `${baseUrl}/reset-password?token=${token}`;
  const html = emailBase(`
    <p class="title">Reset Your Password</p>
    <p class="text">Hi ${name}, we received a request to reset your Zebvix account password.</p>
    <div style="text-align:center;margin:24px 0">
      <a href="${link}" class="btn">Reset Password</a>
    </div>
    <p class="text" style="font-size:12px;color:#64748b">Or copy this link:<br/><span class="badge">${link}</span></p>
    <hr class="divider"/>
    <p class="warn">⚠️ This link expires in 1 hour. If you did not request a password reset, your account may be compromised — change your password immediately.</p>
  `);
  return sendEmail(to, "Reset your Zebvix password", html);
}

export async function sendEmailOtp(to: string, name: string, otp: string, purpose: string, expiryMinutes: number): Promise<boolean> {
  const purposeLabels: Record<string, string> = {
    verification: "Email Verification",
    login: "Login Verification",
    withdrawal: "Withdrawal Confirmation",
    security: "Security Verification",
    change_email: "Email Change Confirmation",
  };
  const label = purposeLabels[purpose] ?? "OTP Verification";
  const html = emailBase(`
    <p class="title">${label}</p>
    <p class="text">Hi ${name || "User"}, your one-time verification code is:</p>
    <div class="otp-box">
      <div class="otp">${otp}</div>
      <div class="otp-label">Expires in ${expiryMinutes} minutes</div>
    </div>
    <p class="text">Enter this code to complete your ${label.toLowerCase()}. Do not share this code with anyone.</p>
    <p class="warn">⚠️ If you did not request this code, please secure your account immediately by changing your password.</p>
  `);
  return sendEmail(to, `Zebvix ${label} — ${otp}`, html);
}

export async function sendWelcomeEmail(to: string, name: string): Promise<boolean> {
  const html = emailBase(`
    <p class="title">Welcome to Zebvix Exchange! 🎉</p>
    <p class="text">Hi ${name}, your account has been successfully created. You now have access to institutional-grade crypto trading.</p>
    <p class="text">To get started:</p>
    <ol style="color:#94a3b8;font-size:14px;line-height:2">
      <li>Complete your profile</li>
      <li>Verify your email address</li>
      <li>Fund your wallet</li>
      <li>Start trading</li>
    </ol>
    <hr class="divider"/>
    <p class="text" style="font-size:12px">Need help? Contact us at <a href="mailto:support@zebvix.com" style="color:#3b82f6">support@zebvix.com</a></p>
  `);
  return sendEmail(to, "Welcome to Zebvix Exchange", html);
}

export async function sendLoginAlert(to: string, name: string, ip: string, browser: string, os: string, location: string): Promise<boolean> {
  const html = emailBase(`
    <p class="title">New Login to Your Account</p>
    <p class="text">Hi ${name}, a new login was detected on your Zebvix account.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0">
      <tr><td style="padding:8px 0;color:#64748b;font-size:13px;width:40%">Browser</td><td style="color:#e2e8f0;font-size:13px">${browser}</td></tr>
      <tr><td style="padding:8px 0;color:#64748b;font-size:13px">Operating System</td><td style="color:#e2e8f0;font-size:13px">${os}</td></tr>
      <tr><td style="padding:8px 0;color:#64748b;font-size:13px">IP Address</td><td style="color:#e2e8f0;font-size:13px;font-family:monospace">${ip}</td></tr>
      <tr><td style="padding:8px 0;color:#64748b;font-size:13px">Location</td><td style="color:#e2e8f0;font-size:13px">${location || "Unknown"}</td></tr>
      <tr><td style="padding:8px 0;color:#64748b;font-size:13px">Time</td><td style="color:#e2e8f0;font-size:13px">${new Date().toUTCString()}</td></tr>
    </table>
    <p class="warn">⚠️ If this was not you, immediately <a href="#" style="color:#f59e0b">terminate all sessions</a> and change your password.</p>
  `);
  return sendEmail(to, "New login detected on your Zebvix account", html);
}

export async function sendSecurityAlert(to: string, name: string, event: string, description: string): Promise<boolean> {
  const html = emailBase(`
    <p class="title">🔐 Security Alert</p>
    <p class="text">Hi ${name}, a security event occurred on your Zebvix account.</p>
    <div style="background:#1e293b;border:1px solid #ef444433;border-radius:8px;padding:16px;margin:16px 0">
      <p style="margin:0 0 6px;font-weight:700;color:#fca5a5;font-size:14px">${event}</p>
      <p style="margin:0;color:#94a3b8;font-size:13px">${description}</p>
    </div>
    <p class="text">If you performed this action, you can ignore this email. Otherwise, please secure your account immediately.</p>
  `);
  return sendEmail(to, `Zebvix Security Alert: ${event}`, html);
}
