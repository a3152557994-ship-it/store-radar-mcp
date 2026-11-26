/**
 * Universal WebCrypto Ed25519 (OPC1.) + Creem (creem.io) License Verification & Webhook HMAC.
 * Zero Node-only dependencies — runs identically in Cloudflare Workers, Edge runtimes, and Node.js >=20.
 */

export const PRODUCT_SLUG = "store-radar-mcp";
export const PUBLIC_SPKI_BASE64 = "MCowBQYDK2VwAyEAP5NCVP7CT0tgaGLSGMe4r87SjYRWTM6gN6igBZYSXys=";

function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64Url(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  for (let i = 0; i < u8.length; i += 1) {
    bin += String.fromCharCode(u8[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function pemToPkcs8Bytes(pemOrB64) {
  const cleaned = String(pemOrB64 || "")
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  return base64ToBytes(cleaned);
}

/**
 * Mint an official Ed25519 `OPC1.<base64url_payload>.<base64url_sig>` license key using WebCrypto.
 */
export async function mintOpc1LicenseWeb(
  {
    product = PRODUCT_SLUG,
    email = "buyer@creem.io",
    plan = "lifetime",
    days = 0,
    orderRef = "",
    nowSec = Math.floor(Date.now() / 1000),
  } = {},
  privateKeyPem = "",
) {
  const rawPem = String(privateKeyPem || "").trim();
  if (!rawPem) return null;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("WebCrypto SubtleCrypto unavailable");

  const pkcs8 = pemToPkcs8Bytes(rawPem);
  const privKey = await subtle.importKey("pkcs8", pkcs8, { name: "Ed25519" }, false, ["sign"]);

  const normalizedPlan = String(plan || "lifetime").toLowerCase();
  const resolvedDays =
    Number(days) > 0
      ? Number(days)
      : normalizedPlan === "monthly" || normalizedPlan === "month"
        ? 35
        : normalizedPlan === "annual" || normalizedPlan === "yearly"
          ? 370
          : 0;

  const payload = {
    v: 1,
    p: String(product || PRODUCT_SLUG),
    e: String(email || "buyer@creem.io").trim().toLowerCase(),
    plan: normalizedPlan,
    iat: Number(nowSec),
    exp: resolvedDays > 0 ? Number(nowSec) + resolvedDays * 86400 : 0,
    ...(orderRef ? { ref: String(orderRef) } : {}),
  };

  const enc = new TextEncoder();
  const payloadB64 = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const sigBuf = await subtle.sign("Ed25519", privKey, enc.encode(`OPC1.${payloadB64}`));
  return {
    token: `OPC1.${payloadB64}.${bytesToBase64Url(sigBuf)}`,
    payload,
  };
}

function base64UrlToBytes(b64url) {
  const normalized = String(b64url || "").replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  return base64ToBytes(normalized + "=".repeat(padLen));
}

function hexFromBytes(bytes) {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqualStr(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  if (sa.length !== sb.length || sa.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i += 1) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Verify an offline `OPC1.<base64url_payload>.<base64url_sig>` token using WebCrypto Ed25519.
 */
export async function verifyOpc1TokenWeb(token, options = {}) {
  const {
    expectedProduct = PRODUCT_SLUG,
    publicSpkiBase64 = PUBLIC_SPKI_BASE64,
    nowSec = Math.floor(Date.now() / 1000),
  } = options;

  if (typeof token !== "string" || !token.trim()) {
    return { valid: false, reason: "EMPTY_TOKEN" };
  }
  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts[0] !== "OPC1" || !parts[1] || !parts[2]) {
    return { valid: false, reason: "BAD_FORMAT" };
  }

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    return { valid: false, reason: "NO_WEBCRYPTO" };
  }

  try {
    const [, payloadB64, sigB64] = parts;
    const key = await subtle.importKey(
      "spki",
      base64ToBytes(publicSpkiBase64),
      { name: "Ed25519" },
      false,
      ["verify"],
    );
    const verified = await subtle.verify(
      "Ed25519",
      key,
      base64UrlToBytes(sigB64),
      new TextEncoder().encode(`OPC1.${payloadB64}`),
    );
    if (!verified) {
      return { valid: false, reason: "BAD_SIGNATURE" };
    }
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payloadB64)));
    if (!payload || typeof payload !== "object" || !("p" in payload)) {
      return { valid: false, reason: "BAD_PAYLOAD" };
    }
    if (expectedProduct && payload.p !== expectedProduct && payload.p !== "*") {
      return { valid: false, reason: "PRODUCT_MISMATCH", payload };
    }
    if (typeof payload.exp === "number" && payload.exp > 0 && nowSec > payload.exp) {
      return { valid: false, reason: "EXPIRED", payload };
    }
    return { valid: true, provider: "opc1", reason: "ACTIVE", payload };
  } catch (err) {
    return { valid: false, reason: "VERIFY_ERROR", message: err?.message || String(err) };
  }
}

/**
 * Validate a Creem (`creem.io`) license key via Creem REST API (`/v1/licenses/validate`).
 */
export async function verifyCreemLicenseKey(licenseKey, options = {}) {
  const key = String(licenseKey || "").trim();
  const apiKey = String(options.creemApiKey || "").trim();
  const baseUrl = String(options.creemBaseUrl || "https://api.creem.io/v1").replace(/\/+$/, "");
  const fetcher = options.fetcher || globalThis.fetch;

  if (!key) return { valid: false, reason: "EMPTY_KEY" };
  if (!apiKey) return { valid: false, reason: "CREEM_NOT_CONFIGURED" };

  try {
    const body = { key };
    if (options.instanceId) body.instance_id = options.instanceId;
    const res = await fetcher(`${baseUrl}/licenses/validate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs || 6000),
    });

    if (!res.ok) {
      return { valid: false, reason: `CREEM_HTTP_${res.status}` };
    }
    const data = await res.json();
    const status = String(data?.status || "").toLowerCase();
    const isActive = status === "active" || data?.valid === true;
    if (!isActive) {
      return { valid: false, reason: `CREEM_STATUS_${status || "INVALID"}`, raw: data };
    }
    return {
      valid: true,
      provider: "creem",
      reason: "ACTIVE",
      payload: {
        id: data.id || null,
        status: data.status || "active",
        expiresAt: data.expires_at || null,
        activation: data.activation ?? null,
      },
    };
  } catch (err) {
    return { valid: false, reason: "CREEM_NETWORK_ERROR", message: err?.message || String(err) };
  }
}

/**
 * Verify a Pro key using either offline OPC1 Ed25519 OR Creem live API validation.
 */
export async function verifyProEntitlement(candidateKey, options = {}) {
  const token = String(candidateKey || "").trim();
  if (!token) {
    return { active: false, tier: "free", reason: "MISSING_LICENSE" };
  }

  // Fast-path 1: Offline Ed25519 OPC1.<payload>.<sig>
  if (token.startsWith("OPC1.")) {
    const res = await verifyOpc1TokenWeb(token, options);
    if (res.valid) {
      return { active: true, tier: "pro", provider: "opc1", reason: "ACTIVE", payload: res.payload };
    }
    return { active: false, tier: "free", provider: "opc1", reason: res.reason };
  }

  // Fast-path 2: Creem License Key (validated via Creem /v1/licenses/validate)
  if (options.creemApiKey) {
    const res = await verifyCreemLicenseKey(token, options);
    if (res.valid) {
      return { active: true, tier: "pro", provider: "creem", reason: "ACTIVE", payload: res.payload };
    }
    return { active: false, tier: "free", provider: "creem", reason: res.reason };
  }

  return { active: false, tier: "free", reason: "UNRECOGNIZED_KEY_FORMAT" };
}

/**
 * Verify Creem Webhook HMAC-SHA256 `creem-signature` header against raw request body text.
 */
export async function verifyCreemWebhookSignature(rawBodyText, signatureHeader, webhookSecret) {
  const sig = String(signatureHeader || "").trim().toLowerCase();
  const secret = String(webhookSecret || "").trim();
  if (!sig || !secret) return false;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return false;

  const enc = new TextEncoder();
  const key = await subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await subtle.sign("HMAC", key, enc.encode(String(rawBodyText || "")));
  const expectedHex = hexFromBytes(mac);
  return timingSafeEqualStr(sig, expectedHex);
}
