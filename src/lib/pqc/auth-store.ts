import crypto from "node:crypto";

export interface UserRecord {
  email: string;
  name: string;
  organization: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
  updatedAt: string;
}

const AUTH_SECRET =
  process.env.PQC_AUTH_SECRET ?? "pqc-device-assurance-v2-ephemeral-signing-key";

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function createInitialStore(): Map<string, UserRecord> {
  const store = new Map<string, UserRecord>();
  const demoSalt = "pqc-demo-salt-2026";
  store.set("contact@apolloaiglobalcompany.com", {
    email: "contact@apolloaiglobalcompany.com",
    name: "Apollo AI Global Support",
    organization: "Apollo AI Global Company",
    salt: demoSalt,
    passwordHash: hashPassword("ApolloPQC#2026", demoSalt),
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });
  return store;
}

// Persist across hot reloads in dev and warm serverless invocations
const globalForAuth = globalThis as unknown as {
  __pqcUserStore?: Map<string, UserRecord>;
};

export const userStore: Map<string, UserRecord> =
  globalForAuth.__pqcUserStore ?? createInitialStore();
globalForAuth.__pqcUserStore = userStore;

export function registerUser(params: {
  email: string;
  password: string;
  name?: string;
  organization?: string;
}): { ok: true; user: Omit<UserRecord, "passwordHash" | "salt"> } | { ok: false; error: string } {
  const email = params.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (params.password.length < 8) {
    return { ok: false, error: "Password must be at least 8 characters long." };
  }
  if (userStore.has(email)) {
    return { ok: false, error: "An account with this email is already registered." };
  }

  const salt = crypto.randomBytes(16).toString("hex");
  const now = new Date().toISOString();
  const record: UserRecord = {
    email,
    name: params.name?.trim() || email.split("@")[0],
    organization: params.organization?.trim() || "OEM Engineering",
    salt,
    passwordHash: hashPassword(params.password, salt),
    createdAt: now,
    updatedAt: now,
  };
  userStore.set(email, record);
  return {
    ok: true,
    user: {
      email: record.email,
      name: record.name,
      organization: record.organization,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    },
  };
}

export function authenticateUser(
  emailRaw: string,
  password: string
): { ok: true; user: { email: string; name: string; organization: string } } | { ok: false; error: string } {
  const email = emailRaw.trim().toLowerCase();
  const record = userStore.get(email);
  if (!record) {
    return { ok: false, error: "Invalid email or password." };
  }
  const candidate = Buffer.from(hashPassword(password, record.salt), "hex");
  const expected = Buffer.from(record.passwordHash, "hex");
  if (candidate.length !== expected.length || !crypto.timingSafeEqual(candidate, expected)) {
    return { ok: false, error: "Invalid email or password." };
  }
  return {
    ok: true,
    user: {
      email: record.email,
      name: record.name,
      organization: record.organization,
    },
  };
}

/**
 * Creates a stateless HMAC-SHA256 signed password reset token valid for 30 minutes
 * so reset links work reliably across Vercel serverless instances.
 */
export function createPasswordResetToken(emailRaw: string): string {
  const email = emailRaw.trim().toLowerCase();
  const exp = Date.now() + 30 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ email, exp }), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", AUTH_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyPasswordResetToken(
  token: string
): { valid: true; email: string } | { valid: false; error: string } {
  const parts = token.split(".");
  if (parts.length !== 2) {
    return { valid: false, error: "Malformed reset token." };
  }
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", AUTH_SECRET)
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, error: "Invalid or tampered password reset token." };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      email?: string;
      exp?: number;
    };
    if (!parsed.email || !parsed.exp || Date.now() > parsed.exp) {
      return { valid: false, error: "Password reset link has expired. Please request a new one." };
    }
    return { valid: true, email: parsed.email };
  } catch {
    return { valid: false, error: "Invalid token payload." };
  }
}

export function updateUserPassword(
  emailRaw: string,
  newPassword: string
): { ok: true } | { ok: false; error: string } {
  const email = emailRaw.trim().toLowerCase();
  if (newPassword.length < 8) {
    return { ok: false, error: "New password must be at least 8 characters long." };
  }

  const salt = crypto.randomBytes(16).toString("hex");
  const now = new Date().toISOString();
  const existing = userStore.get(email);
  if (existing) {
    existing.salt = salt;
    existing.passwordHash = hashPassword(newPassword, salt);
    existing.updatedAt = now;
    userStore.set(email, existing);
  } else {
    // Support serverless cold-start where token is cryptographically verified for this email
    userStore.set(email, {
      email,
      name: email.split("@")[0],
      organization: "Verified Account",
      salt,
      passwordHash: hashPassword(newPassword, salt),
      createdAt: now,
      updatedAt: now,
    });
  }
  return { ok: true };
}
