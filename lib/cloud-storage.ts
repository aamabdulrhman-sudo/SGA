import "server-only";
import crypto from "crypto";
import { prisma } from "./prisma";

export type StorageProvider = "LOCAL" | "GOOGLE_DRIVE" | "ONEDRIVE" | "S3" | "WEBDAV";

export type CloudStorageConfig = {
  provider: StorageProvider;
  googleDrive: {
    serviceAccountJson: string;
    rootFolderId: string;
  };
  oneDrive: {
    tenantId: string;
    clientId: string;
    clientSecret: string;
    driveId: string;
    userPrincipalName: string;
    baseFolder: string;
  };
  s3: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
    pathStyle: boolean;
  };
  webdav: {
    baseUrl: string;
    username: string;
    password: string;
  };
};

export const DEFAULT_CLOUD_STORAGE: CloudStorageConfig = {
  provider: "LOCAL",
  googleDrive: {
    serviceAccountJson: "",
    rootFolderId: "",
  },
  oneDrive: {
    tenantId: "",
    clientId: "",
    clientSecret: "",
    driveId: "",
    userPrincipalName: "",
    baseFolder: "SGA-Documents",
  },
  s3: {
    endpoint: "",
    region: "auto",
    bucket: "",
    accessKeyId: "",
    secretAccessKey: "",
    pathStyle: true,
  },
  webdav: {
    baseUrl: "",
    username: "",
    password: "",
  },
};

const VALID_PROVIDERS = new Set<StorageProvider>(["LOCAL", "GOOGLE_DRIVE", "ONEDRIVE", "S3", "WEBDAV"]);

export async function getCloudStorageConfig(): Promise<CloudStorageConfig> {
  const row = await prisma.setting.findUnique({ where: { key: "cloud_storage" } });
  if (!row) return DEFAULT_CLOUD_STORAGE;
  try {
    const parsed = JSON.parse(row.value);
    const provider: StorageProvider = VALID_PROVIDERS.has(parsed.provider) ? parsed.provider : "LOCAL";
    return {
      provider,
      googleDrive: { ...DEFAULT_CLOUD_STORAGE.googleDrive, ...parsed.googleDrive },
      oneDrive: { ...DEFAULT_CLOUD_STORAGE.oneDrive, ...parsed.oneDrive },
      s3: { ...DEFAULT_CLOUD_STORAGE.s3, ...parsed.s3 },
      webdav: { ...DEFAULT_CLOUD_STORAGE.webdav, ...parsed.webdav },
    };
  } catch {
    return DEFAULT_CLOUD_STORAGE;
  }
}

export async function saveCloudStorageConfig(config: CloudStorageConfig) {
  await prisma.setting.upsert({
    where: { key: "cloud_storage" },
    update: { value: JSON.stringify(config) },
    create: { key: "cloud_storage", value: JSON.stringify(config) },
  });
}

// ============================================================
// 1) GOOGLE DRIVE (Service Account JWT RS256 -> Drive API v3)
// ============================================================
let gTokenCache: { key: string; token: string; exp: number } | null = null;

function b64url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function getGoogleDriveToken(serviceAccountJson: string): Promise<string> {
  const parsed = JSON.parse(serviceAccountJson);
  const clientEmail = String(parsed.client_email || "");
  const privateKey = String(parsed.private_key || "");
  if (!clientEmail || !privateKey) {
    throw new Error("ملف Google Service Account JSON غير مكتمل (ينقص client_email أو private_key)");
  }

  const cacheKey = crypto.createHash("sha256").update(clientEmail + privateKey.slice(0, 40)).digest("hex");
  if (gTokenCache && gTokenCache.key === cacheKey && gTokenCache.exp > Date.now() + 60_000) {
    return gTokenCache.token;
  }

  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(
    JSON.stringify({
      iss: clientEmail,
      scope: "https://www.googleapis.com/auth/drive",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })
  );
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const sig = b64url(signer.sign(privateKey));
  const assertion = `${header}.${claim}.${sig}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal: AbortSignal.timeout(12_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`فشل توثيق Google Drive: ${data.error_description || data.error || res.status}`);
  }
  gTokenCache = { key: cacheKey, token: data.access_token, exp: Date.now() + (Number(data.expires_in || 3600) - 120) * 1000 };
  return data.access_token;
}

async function ensureGoogleSubfolder(token: string, parentId: string, folderName: string): Promise<string> {
  const safe = folderName.replace(/'/g, "");
  const q = encodeURIComponent(
    `name='${safe}' and '${parentId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) }
  );
  if (listRes.ok) {
    const listData = await listRes.json().catch(() => ({}));
    if (listData.files?.[0]?.id) return listData.files[0].id;
  }

  const createRes = await fetch("https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: safe,
      mimeType: "application/vnd.google-apps.folder",
      parents: [parentId],
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const created = await createRes.json().catch(() => ({}));
  if (!createRes.ok || !created.id) {
    throw new Error(`تعذر إنشاء مجلد الشركة في Google Drive: ${created.error?.message || createRes.status}`);
  }
  return created.id;
}

export async function uploadToGoogleDrive(
  cfg: CloudStorageConfig["googleDrive"],
  companyId: string,
  fileName: string,
  mimeType: string,
  buffer: Buffer
): Promise<string> {
  const token = await getGoogleDriveToken(cfg.serviceAccountJson);
  const companyFolderId = await ensureGoogleSubfolder(token, cfg.rootFolderId.trim(), `company_${companyId}`);

  const boundary = `sga_boundary_${crypto.randomBytes(8).toString("hex")}`;
  const meta = JSON.stringify({ name: fileName, parents: [companyFolderId] });
  const preamble = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${mimeType || "application/octet-stream"}\r\n\r\n`,
    "utf8"
  );
  const epilogue = Buffer.from(`\r\n--${boundary}--`, "utf8");
  const body = Buffer.concat([preamble, buffer, epilogue]);

  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
      signal: AbortSignal.timeout(30_000),
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    throw new Error(`فشل الرفع إلى Google Drive: ${data.error?.message || res.status}`);
  }
  return `gdrive://${data.id}`;
}

export async function readFromGoogleDrive(cfg: CloudStorageConfig["googleDrive"], fileId: string): Promise<Buffer | null> {
  try {
    const token = await getGoogleDriveToken(cfg.serviceAccountJson);
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
      { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) }
    );
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

export async function deleteFromGoogleDrive(cfg: CloudStorageConfig["googleDrive"], fileId: string): Promise<void> {
  try {
    const token = await getGoogleDriveToken(cfg.serviceAccountJson);
    await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
      { method: "DELETE", headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) }
    );
  } catch {
    // ignore delete failure
  }
}

// ============================================================
// 2) MICROSOFT ONEDRIVE / SHAREPOINT (Microsoft Graph API)
// ============================================================
let msTokenCache: { key: string; token: string; exp: number } | null = null;

async function getOneDriveToken(cfg: CloudStorageConfig["oneDrive"]): Promise<string> {
  const { tenantId, clientId, clientSecret } = cfg;
  if (!tenantId.trim() || !clientId.trim() || !clientSecret.trim()) {
    throw new Error("بيانات Microsoft OneDrive غير مكتملة (Tenant ID / Client ID / Client Secret)");
  }
  const cacheKey = crypto.createHash("sha256").update(`${tenantId}:${clientId}:${clientSecret.slice(0, 12)}`).digest("hex");
  if (msTokenCache && msTokenCache.key === cacheKey && msTokenCache.exp > Date.now() + 60_000) {
    return msTokenCache.token;
  }
  const res = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(tenantId.trim())}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId.trim(),
        client_secret: clientSecret.trim(),
        scope: "https://graph.microsoft.com/.default",
        grant_type: "client_credentials",
      }),
      signal: AbortSignal.timeout(12_000),
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`فشل توثيق OneDrive: ${data.error_description || data.error || res.status}`);
  }
  msTokenCache = { key: cacheKey, token: data.access_token, exp: Date.now() + (Number(data.expires_in || 3600) - 120) * 1000 };
  return data.access_token;
}

function oneDriveBasePrefix(cfg: CloudStorageConfig["oneDrive"]): string {
  if (cfg.driveId.trim()) return `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(cfg.driveId.trim())}`;
  if (cfg.userPrincipalName.trim()) {
    return `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(cfg.userPrincipalName.trim())}/drive`;
  }
  throw new Error("أدخل Drive ID أو البريد الإلكتروني لحساب OneDrive (User Principal Name)");
}

export async function uploadToOneDrive(
  cfg: CloudStorageConfig["oneDrive"],
  relPath: string,
  mimeType: string,
  buffer: Buffer
): Promise<string> {
  const token = await getOneDriveToken(cfg);
  const base = oneDriveBasePrefix(cfg);
  const folder = (cfg.baseFolder || "SGA-Documents").replace(/^\/+|\/+$/g, "");
  const fullPath = `${folder}/${relPath.replace(/^\/+/, "")}`;
  const encodedPath = fullPath.split("/").map(encodeURIComponent).join("/");

  const res = await fetch(`${base}/root:/${encodedPath}:/content`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": mimeType || "application/octet-stream",
    },
    body: new Uint8Array(buffer),
    signal: AbortSignal.timeout(30_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    throw new Error(`فشل الرفع إلى OneDrive: ${data.error?.message || res.status}`);
  }
  return `onedrive://${data.id}`;
}

export async function readFromOneDrive(cfg: CloudStorageConfig["oneDrive"], itemId: string): Promise<Buffer | null> {
  try {
    const token = await getOneDriveToken(cfg);
    const base = oneDriveBasePrefix(cfg);
    const res = await fetch(`${base}/items/${encodeURIComponent(itemId)}/content`, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "follow",
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

export async function deleteFromOneDrive(cfg: CloudStorageConfig["oneDrive"], itemId: string): Promise<void> {
  try {
    const token = await getOneDriveToken(cfg);
    const base = oneDriveBasePrefix(cfg);
    await fetch(`${base}/items/${encodeURIComponent(itemId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    // ignore
  }
}

// ============================================================
// 3) S3-COMPATIBLE (Cloudflare R2 / Amazon S3 / Backblaze B2 / MinIO)
// ============================================================
function sha256Hex(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function hmac(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

async function s3Request(
  cfg: CloudStorageConfig["s3"],
  method: "PUT" | "GET" | "DELETE" | "HEAD",
  objectKey: string,
  body?: Buffer,
  contentType?: string,
  query = ""
): Promise<Response> {
  const endpointRaw = cfg.endpoint.trim().replace(/\/+$/, "");
  const bucket = cfg.bucket.trim();
  const region = (cfg.region || "auto").trim();
  if (!endpointRaw || !bucket || !cfg.accessKeyId.trim() || !cfg.secretAccessKey.trim()) {
    throw new Error("إعدادات التخزين السحابي S3 / R2 غير مكتملة");
  }

  const parsedUrl = new URL(endpointRaw);
  const encodedKey = objectKey
    ? objectKey.split("/").map((s) => encodeURIComponent(s)).join("/")
    : "";
  let host = parsedUrl.host;
  let canonicalUri = "/";
  if (cfg.pathStyle) {
    canonicalUri = encodedKey ? `/${encodeURIComponent(bucket)}/${encodedKey}` : `/${encodeURIComponent(bucket)}`;
  } else {
    host = `${bucket}.${parsedUrl.host}`;
    canonicalUri = encodedKey ? `/${encodedKey}` : "/";
  }

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body || "");

  const headersToSign: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (contentType) headersToSign["content-type"] = contentType;

  const sortedKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headersToSign[k]}\n`).join("");
  const signedHeaders = sortedKeys.join(";");

  const canonicalRequest = [method, canonicalUri, query, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, credentialScope, sha256Hex(canonicalRequest)].join("\n");

  const kDate = hmac(`AWS4${cfg.secretAccessKey.trim()}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const signature = crypto.createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

  const authHeader = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId.trim()}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const url = `${parsedUrl.protocol}//${host}${canonicalUri}${query ? `?${query}` : ""}`;
  const reqHeaders: Record<string, string> = {
    Authorization: authHeader,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (contentType) reqHeaders["Content-Type"] = contentType;

  return await fetch(url, {
    method,
    headers: reqHeaders,
    body: body ? new Uint8Array(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
}

export async function uploadToS3(
  cfg: CloudStorageConfig["s3"],
  key: string,
  mimeType: string,
  buffer: Buffer
): Promise<string> {
  const res = await s3Request(cfg, "PUT", key, buffer, mimeType || "application/octet-stream");
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`فشل الرفع إلى S3/R2 (HTTP ${res.status}): ${txt.slice(0, 180)}`);
  }
  return `s3://${key}`;
}

export async function readFromS3(cfg: CloudStorageConfig["s3"], key: string): Promise<Buffer | null> {
  try {
    const res = await s3Request(cfg, "GET", key);
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

export async function deleteFromS3(cfg: CloudStorageConfig["s3"], key: string): Promise<void> {
  try {
    await s3Request(cfg, "DELETE", key);
  } catch {
    // ignore
  }
}

// ============================================================
// 4) WEBDAV (Nextcloud / ownCloud / Box / Custom Cloud)
// ============================================================
function webdavAuthHeader(cfg: CloudStorageConfig["webdav"]): Record<string, string> {
  if (!cfg.username.trim()) return {};
  const b64 = Buffer.from(`${cfg.username.trim()}:${cfg.password}`, "utf8").toString("base64");
  return { Authorization: `Basic ${b64}` };
}

export async function uploadToWebDav(
  cfg: CloudStorageConfig["webdav"],
  relPath: string,
  mimeType: string,
  buffer: Buffer
): Promise<string> {
  const base = cfg.baseUrl.trim().replace(/\/+$/, "");
  if (!base) throw new Error("رابط خادم WebDAV مطلوب");
  const auth = webdavAuthHeader(cfg);

  // Create intermediate directories via MKCOL
  const parts = relPath.split("/").filter(Boolean);
  let cur = base;
  for (let i = 0; i < parts.length - 1; i++) {
    cur += `/${encodeURIComponent(parts[i])}`;
    await fetch(cur, { method: "MKCOL", headers: auth, signal: AbortSignal.timeout(8_000) }).catch(() => {});
  }

  const targetUrl = `${base}/${parts.map(encodeURIComponent).join("/")}`;
  const res = await fetch(targetUrl, {
    method: "PUT",
    headers: { ...auth, "Content-Type": mimeType || "application/octet-stream" },
    body: new Uint8Array(buffer),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    throw new Error(`فشل الرفع إلى WebDAV (HTTP ${res.status})`);
  }
  return `webdav://${relPath}`;
}

export async function readFromWebDav(cfg: CloudStorageConfig["webdav"], relPath: string): Promise<Buffer | null> {
  try {
    const base = cfg.baseUrl.trim().replace(/\/+$/, "");
    const parts = relPath.split("/").filter(Boolean);
    const res = await fetch(`${base}/${parts.map(encodeURIComponent).join("/")}`, {
      headers: webdavAuthHeader(cfg),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

export async function deleteFromWebDav(cfg: CloudStorageConfig["webdav"], relPath: string): Promise<void> {
  try {
    const base = cfg.baseUrl.trim().replace(/\/+$/, "");
    const parts = relPath.split("/").filter(Boolean);
    await fetch(`${base}/${parts.map(encodeURIComponent).join("/")}`, {
      method: "DELETE",
      headers: webdavAuthHeader(cfg),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    // ignore
  }
}

// ============================================================
// Connection Test for Admin UI
// ============================================================
export async function testCloudStorageConnection(cfg: CloudStorageConfig): Promise<{ ok: boolean; message: string }> {
  try {
    if (cfg.provider === "LOCAL") {
      return { ok: true, message: "التخزين المحلي المعزول يعمل وجاهز على السيرفر" };
    }
    if (cfg.provider === "GOOGLE_DRIVE") {
      if (!cfg.googleDrive.serviceAccountJson.trim() || !cfg.googleDrive.rootFolderId.trim()) {
        return { ok: false, message: "أدخل ملف Service Account JSON ومعرّف مجلد Google Drive (Folder ID)" };
      }
      const token = await getGoogleDriveToken(cfg.googleDrive.serviceAccountJson);
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cfg.googleDrive.rootFolderId.trim())}?fields=id,name,mimeType&supportsAllDrives=true`,
        { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(12_000) }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, message: `تعذر الوصول لمجلد Google Drive: ${data.error?.message || res.status} — تأكد من مشاركة المجلد مع بريد الـ Service Account بصلاحية Editor` };
      }
      return { ok: true, message: `تم الربط بنجاح مع مجلد Google Drive: «${data.name}»` };
    }
    if (cfg.provider === "ONEDRIVE") {
      const token = await getOneDriveToken(cfg.oneDrive);
      const base = oneDriveBasePrefix(cfg.oneDrive);
      const res = await fetch(base, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(12_000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, message: `تعذر الوصول إلى OneDrive: ${data.error?.message || res.status}` };
      }
      return { ok: true, message: `تم الربط بنجاح مع OneDrive (${data.name || data.driveType || "Drive"})` };
    }
    if (cfg.provider === "S3") {
      const res = await s3Request(cfg.s3, "GET", "", undefined, undefined, "list-type=2&max-keys=1");
      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        return { ok: false, message: `تعذر الاتصال بـ S3/R2 (HTTP ${res.status}): ${txt.slice(0, 140)}` };
      }
      return { ok: true, message: `تم الاتصال بنجاح بحاوية S3/R2: «${cfg.s3.bucket}»` };
    }
    if (cfg.provider === "WEBDAV") {
      const base = cfg.webdav.baseUrl.trim().replace(/\/+$/, "");
      if (!base) return { ok: false, message: "أدخل رابط خادم WebDAV" };
      const res = await fetch(base, {
        method: "OPTIONS",
        headers: webdavAuthHeader(cfg.webdav),
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok && res.status !== 204) {
        return { ok: false, message: `فشل الاتصال بخادم WebDAV (HTTP ${res.status})` };
      }
      return { ok: true, message: "تم الاتصال بنجاح بخادم WebDAV السحابي" };
    }
    return { ok: false, message: "مزود غير معروف" };
  } catch (e: any) {
    return { ok: false, message: e?.message || "حدث خطأ أثناء الاتصال بالتخزين السحابي" };
  }
}
