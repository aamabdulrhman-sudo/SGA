import "server-only";
import { mkdir, writeFile, readFile, unlink } from "fs/promises";
import path from "path";
import crypto from "crypto";

/**
 * مسار التخزين المعزول لمستندات الشركات — خارج مجلد public لضمان عدم الوصول لأي ملف بدون مصادقة وانتماء للشركة.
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
}): Promise<{ storagePath: string; ext: string }> {
  const safeCompany = sanitizeSegment(params.companyId);
  const safeCat = sanitizeSegment(params.category.toLowerCase()) || "general";
  if (!safeCompany) throw new Error("Invalid companyId for storage");

  const ext = (params.originalName.split(".").pop() || "bin")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 8) || "bin";
  const fileName = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${ext}`;

  const relPath = path.posix.join("companies", safeCompany, safeCat, fileName);
  const absDir = path.join(getStorageRoot(), "companies", safeCompany, safeCat);
  await mkdir(absDir, { recursive: true });
  await writeFile(path.join(absDir, fileName), params.buffer);

  return { storagePath: relPath, ext };
}

export async function readCompanyFile(storagePath: string): Promise<Buffer | null> {
  const root = path.resolve(getStorageRoot());
  const full = path.resolve(root, storagePath);
  // حماية ضد Path Traversal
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
