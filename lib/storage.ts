import "server-only";
import { mkdir, writeFile, readFile, unlink } from "fs/promises";
import path from "path";
import crypto from "crypto";
import {
  getCloudStorageConfig,
  uploadToGoogleDrive,
  readFromGoogleDrive,
  deleteFromGoogleDrive,
  uploadToOneDrive,
  readFromOneDrive,
  deleteFromOneDrive,
  uploadToS3,
  readFromS3,
  deleteFromS3,
  uploadToWebDav,
  readFromWebDav,
  deleteFromWebDav,
} from "./cloud-storage";

/**
 * مسار التخزين المعزول لمستندات الشركات:
 * - يدعم التخزين السحابي المباشر (Google Drive / OneDrive / S3-R2 / WebDAV) حسب إعدادات مدير المنصة
 * - أو التخزين المحلي المعزول خارج مجلد public
 */
export function getStorageRoot(): string {
  if (process.env.STORAGE_DIR) return process.env.STORAGE_DIR;
  return path.join(process.cwd(), "data", "storage");
}

function sanitizeSegment(seg: string): string {
  return seg.replace(/[^a-zA-Z0-9_-]/g, "");
}

export async function saveCompanyFile(params: {
  companyId: string;
  category: string;
  originalName: string;
  buffer: Buffer;
  mimeType?: string;
}): Promise<{ storagePath: string; ext: string }> {
  const safeCompany = sanitizeSegment(params.companyId);
  const safeCat = sanitizeSegment(params.category.toLowerCase()) || "general";
  if (!safeCompany) throw new Error("Invalid companyId for storage");

  const ext =
    (params.originalName.split(".").pop() || "bin")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 8) || "bin";
  const fileName = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${ext}`;
  const relPath = path.posix.join("companies", safeCompany, safeCat, fileName);
  const mime = params.mimeType || "application/octet-stream";

  const cloudCfg = await getCloudStorageConfig();

  if (cloudCfg.provider === "GOOGLE_DRIVE" && cloudCfg.googleDrive.serviceAccountJson && cloudCfg.googleDrive.rootFolderId) {
    const storagePath = await uploadToGoogleDrive(
      cloudCfg.googleDrive,
      safeCompany,
      `${safeCat}_${fileName}`,
      mime,
      params.buffer
    );
    return { storagePath, ext };
  }

  if (cloudCfg.provider === "ONEDRIVE" && cloudCfg.oneDrive.tenantId && cloudCfg.oneDrive.clientId && cloudCfg.oneDrive.clientSecret) {
    const storagePath = await uploadToOneDrive(cloudCfg.oneDrive, relPath, mime, params.buffer);
    return { storagePath, ext };
  }

  if (cloudCfg.provider === "S3" && cloudCfg.s3.endpoint && cloudCfg.s3.bucket && cloudCfg.s3.accessKeyId) {
    const storagePath = await uploadToS3(cloudCfg.s3, relPath, mime, params.buffer);
    return { storagePath, ext };
  }

  if (cloudCfg.provider === "WEBDAV" && cloudCfg.webdav.baseUrl) {
    const storagePath = await uploadToWebDav(cloudCfg.webdav, relPath, mime, params.buffer);
    return { storagePath, ext };
  }

  // Fallback: isolated local disk storage
  const absDir = path.join(getStorageRoot(), "companies", safeCompany, safeCat);
  await mkdir(absDir, { recursive: true });
  await writeFile(path.join(absDir, fileName), params.buffer);
  return { storagePath: relPath, ext };
}

export async function readCompanyFile(storagePath: string): Promise<Buffer | null> {
  if (storagePath.startsWith("gdrive://")) {
    const cfg = await getCloudStorageConfig();
    return await readFromGoogleDrive(cfg.googleDrive, storagePath.slice("gdrive://".length));
  }
  if (storagePath.startsWith("onedrive://")) {
    const cfg = await getCloudStorageConfig();
    return await readFromOneDrive(cfg.oneDrive, storagePath.slice("onedrive://".length));
  }
  if (storagePath.startsWith("s3://")) {
    const cfg = await getCloudStorageConfig();
    return await readFromS3(cfg.s3, storagePath.slice("s3://".length));
  }
  if (storagePath.startsWith("webdav://")) {
    const cfg = await getCloudStorageConfig();
    return await readFromWebDav(cfg.webdav, storagePath.slice("webdav://".length));
  }

  const root = path.resolve(getStorageRoot());
  const full = path.resolve(root, storagePath);
  if (!full.startsWith(root + path.sep)) {
    return null;
  }
  try {
    return await readFile(full);
  } catch {
    return null;
  }
}

export async function deleteCompanyFile(storagePath: string): Promise<void> {
  if (storagePath.startsWith("link://")) return;
  if (storagePath.startsWith("gdrive://")) {
    const cfg = await getCloudStorageConfig();
    await deleteFromGoogleDrive(cfg.googleDrive, storagePath.slice("gdrive://".length));
    return;
  }
  if (storagePath.startsWith("onedrive://")) {
    const cfg = await getCloudStorageConfig();
    await deleteFromOneDrive(cfg.oneDrive, storagePath.slice("onedrive://".length));
    return;
  }
  if (storagePath.startsWith("s3://")) {
    const cfg = await getCloudStorageConfig();
    await deleteFromS3(cfg.s3, storagePath.slice("s3://".length));
    return;
  }
  if (storagePath.startsWith("webdav://")) {
    const cfg = await getCloudStorageConfig();
    await deleteFromWebDav(cfg.webdav, storagePath.slice("webdav://".length));
    return;
  }

  const root = path.resolve(getStorageRoot());
  const full = path.resolve(root, storagePath);
  if (!full.startsWith(root + path.sep)) return;
  try {
    await unlink(full);
  } catch {
    /* ignore missing file */
  }
}

export function computeSha256(content: string): string {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}
