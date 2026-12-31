import { NextRequest, NextResponse } from "next/server";
import { getSession, isPlatformManager, logAudit } from "@/lib/auth";
import {
  getCloudStorageConfig,
  saveCloudStorageConfig,
  testCloudStorageConnection,
  type CloudStorageConfig,
  type StorageProvider,
} from "@/lib/cloud-storage";

const MASK = "••••••••••••";
const VALID_PROVIDERS = new Set<StorageProvider>(["LOCAL", "GOOGLE_DRIVE", "ONEDRIVE", "S3", "WEBDAV"]);

function keepSecret(incoming: unknown, existing: string): string {
  if (typeof incoming !== "string") return existing;
  const trimmed = incoming.trim();
  if (!trimmed || trimmed === MASK) return existing;
  return trimmed;
}

function maskForClient(cfg: CloudStorageConfig) {
  return {
    provider: cfg.provider,
    googleDrive: {
      rootFolderId: cfg.googleDrive.rootFolderId,
      serviceAccountJson: cfg.googleDrive.serviceAccountJson ? MASK : "",
    },
    oneDrive: {
      ...cfg.oneDrive,
      clientSecret: cfg.oneDrive.clientSecret ? MASK : "",
    },
    s3: {
      ...cfg.s3,
      secretAccessKey: cfg.s3.secretAccessKey ? MASK : "",
    },
    webdav: {
      ...cfg.webdav,
      password: cfg.webdav.password ? MASK : "",
    },
  };
}

function normalize(body: any, existing: CloudStorageConfig): CloudStorageConfig {
  const provider: StorageProvider = VALID_PROVIDERS.has(body?.provider) ? body.provider : existing.provider;
  return {
    provider,
    googleDrive: {
      rootFolderId: String(body?.googleDrive?.rootFolderId ?? existing.googleDrive.rootFolderId).trim(),
      serviceAccountJson: keepSecret(body?.googleDrive?.serviceAccountJson, existing.googleDrive.serviceAccountJson),
    },
    oneDrive: {
      tenantId: String(body?.oneDrive?.tenantId ?? existing.oneDrive.tenantId).trim(),
      clientId: String(body?.oneDrive?.clientId ?? existing.oneDrive.clientId).trim(),
      clientSecret: keepSecret(body?.oneDrive?.clientSecret, existing.oneDrive.clientSecret),
      driveId: String(body?.oneDrive?.driveId ?? existing.oneDrive.driveId).trim(),
      userPrincipalName: String(body?.oneDrive?.userPrincipalName ?? existing.oneDrive.userPrincipalName).trim(),
      baseFolder: String(body?.oneDrive?.baseFolder ?? existing.oneDrive.baseFolder).trim() || "SGA-Documents",
    },
    s3: {
      endpoint: String(body?.s3?.endpoint ?? existing.s3.endpoint).trim(),
      region: String(body?.s3?.region ?? existing.s3.region).trim() || "auto",
      bucket: String(body?.s3?.bucket ?? existing.s3.bucket).trim(),
      accessKeyId: String(body?.s3?.accessKeyId ?? existing.s3.accessKeyId).trim(),
      secretAccessKey: keepSecret(body?.s3?.secretAccessKey, existing.s3.secretAccessKey),
      pathStyle: body?.s3?.pathStyle !== undefined ? !!body.s3.pathStyle : existing.s3.pathStyle,
    },
    webdav: {
      baseUrl: String(body?.webdav?.baseUrl ?? existing.webdav.baseUrl).trim(),
      username: String(body?.webdav?.username ?? existing.webdav.username).trim(),
      password: keepSecret(body?.webdav?.password, existing.webdav.password),
    },
  };
}

/** قراءة إعدادات التخزين السحابي — مدير المنصة فقط (مع إخفاء الأسرار) */
export async function GET() {
  const session = await getSession();
  if (!session || !isPlatformManager(session.role)) {
    return NextResponse.json({ error: "إعدادات التخزين السحابي متاحة لمدير المنصة فقط" }, { status: 403 });
  }
  const cfg = await getCloudStorageConfig();
  return NextResponse.json({ ok: true, config: maskForClient(cfg) });
}

/** حفظ إعدادات التخزين السحابي — مدير المنصة فقط */
export async function PUT(req: NextRequest) {
  const session = await getSession();
  if (!session || !isPlatformManager(session.role)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  const existing = await getCloudStorageConfig();
  const body = await req.json();
  const next = normalize(body, existing);
  await saveCloudStorageConfig(next);
  await logAudit(null, session.name, session.role, "تحديث إعدادات التخزين السحابي", `المزود النشط: ${next.provider}`);
  return NextResponse.json({ ok: true, config: maskForClient(next) });
}

/** اختبار الاتصال بالتخزين السحابي قبل أو بعد الحفظ */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || !isPlatformManager(session.role)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  const existing = await getCloudStorageConfig();
  const body = await req.json().catch(() => ({}));
  const testCfg = body?.config ? normalize(body.config, existing) : existing;
  const result = await testCloudStorageConnection(testCfg);
  if (result.ok) {
    return NextResponse.json({ ok: true, message: result.message });
  }
  return NextResponse.json({ error: result.message }, { status: 400 });
}
