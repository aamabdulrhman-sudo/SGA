"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Cloud, HardDrive, CheckCircle2, XCircle, Plug, Save } from "lucide-react";

type Provider = "LOCAL" | "GOOGLE_DRIVE" | "ONEDRIVE" | "S3" | "WEBDAV";

type StorageConfig = {
  provider: Provider;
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

const EMPTY: StorageConfig = {
  provider: "LOCAL",
  googleDrive: { serviceAccountJson: "", rootFolderId: "" },
  oneDrive: { tenantId: "", clientId: "", clientSecret: "", driveId: "", userPrincipalName: "", baseFolder: "SGA-Documents" },
  s3: { endpoint: "", region: "auto", bucket: "", accessKeyId: "", secretAccessKey: "", pathStyle: true },
  webdav: { baseUrl: "", username: "", password: "" },
};

const PROVIDERS: { key: Provider; label: string; sub: string }[] = [
  { key: "GOOGLE_DRIVE", label: "Google Drive", sub: "حفظ مستندات كل شركة في مجلد معزول على Google Drive" },
  { key: "ONEDRIVE", label: "OneDrive / SharePoint", sub: "ربط مباشر مع Microsoft 365 / OneDrive عبر Graph API" },
  { key: "S3", label: "S3 / Cloudflare R2", sub: "Cloudflare R2 (10GB مجاناً) / Amazon S3 / Backblaze / MinIO" },
  { key: "WEBDAV", label: "WebDAV / Nextcloud", sub: "Nextcloud / ownCloud أو أي تخزين سحابي يدعم WebDAV" },
  { key: "LOCAL", label: "التخزين المحلي", sub: "حفظ معزول داخل السيرفر نفسه (الافتراضي)" },
];

export default function StorageSettings() {
  const [config, setConfig] = useState<StorageConfig>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/storage", { cache: "no-store" });
    const data = await res.json();
    if (data.ok && data.config) {
      setConfig({
        provider: data.config.provider || "LOCAL",
        googleDrive: { ...EMPTY.googleDrive, ...data.config.googleDrive },
        oneDrive: { ...EMPTY.oneDrive, ...data.config.oneDrive },
        s3: { ...EMPTY.s3, ...data.config.s3 },
        webdav: { ...EMPTY.webdav, ...data.config.webdav },
      });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/storage", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (res.ok) {
        if (data.config) setConfig(data.config);
        setMsg({ ok: true, text: "تم حفظ إعدادات التخزين السحابي بنجاح — جميع الملفات الجديدة ستُرفع للمزود المختار تلقائياً" });
      } else {
        setMsg({ ok: false, text: data.error || "فشل الحفظ" });
      }
    } finally {
      setBusy(false);
    }
  }

  async function testConn() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/storage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });
      const data = await res.json();
      if (res.ok) setMsg({ ok: true, text: data.message });
      else setMsg({ ok: false, text: data.error || "فشل اختبار الاتصال" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {msg && (
        <div
          className={`rounded-xl p-3.5 text-sm font-semibold ${
            msg.ok
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-red-50 text-red-700 border border-red-200"
          }`}
        >
          {msg.ok ? <CheckCircle2 className="inline h-4 w-4 ml-1" /> : <XCircle className="inline h-4 w-4 ml-1" />}
          {msg.text}
        </div>
      )}

      {/* اختيار مزود التخزين */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Cloud className="h-5 w-5 text-emerald-600" />
            اختر مزود التخزين السحابي لمستندات الشركات
          </CardTitle>
          <CardDescription>
            يتم عزل ملفات كل شركة تلقائياً داخل مجلد خاص بها، كما يمكنك التبديل بين المزودات في أي وقت دون فقدان الوصول للملفات المرفوعة سابقاً (بالإضافة لدعم إرفاق روابط Google Drive / OneDrive مباشرة داخل خزنة كل شركة).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid md:grid-cols-5 gap-3">
            {PROVIDERS.map((p) => {
              const active = config.provider === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setConfig({ ...config, provider: p.key })}
                  className={`text-right rounded-xl border p-3.5 transition cursor-pointer ${
                    active
                      ? "border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-300"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="font-extrabold text-sm text-navy-800">{p.label}</span>
                    {active && <Badge variant="success" className="text-[10px]">نشط</Badge>}
                  </div>
                  <p className="text-[11px] text-slate-500 leading-5">{p.sub}</p>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* نموذج إعدادات المزود المختار */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            إعدادات: {PROVIDERS.find((p) => p.key === config.provider)?.label}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {config.provider === "GOOGLE_DRIVE" && (
            <>
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 text-xs text-blue-900 leading-6 space-y-1">
                <div><strong>خطوات الربط مع Google Drive (مجاني):</strong></div>
                <div>1. من Google Cloud Console فعّل <strong>Google Drive API</strong> وأنشئ <strong>Service Account</strong> وحمّل مفتاح JSON.</div>
                <div>2. في Google Drive أنشئ مجلداً رئيسياً (مثلاً <code dir="ltr" className="bg-white px-1 rounded">SGA-Vault</code>) وشاركه (Share) مع بريد الـ Service Account بصلاحية <strong>Editor</strong>.</div>
                <div>3. انسخ <strong>معرّف المجلد (Folder ID)</strong> من رابط المجلد في المتصفح (الجزء بعد <code dir="ltr">/folders/</code>) وألصقه أدناه مع محتوى ملف JSON.</div>
              </div>
              <div>
                <Label>معرّف مجلد Google Drive الرئيسي (Root Folder ID) *</Label>
                <Input
                  dir="ltr"
                  placeholder="1AbCdEfGhIjKlMnOpQrStUvWxYz"
                  value={config.googleDrive.rootFolderId}
                  onChange={(e) =>
                    setConfig({ ...config, googleDrive: { ...config.googleDrive, rootFolderId: e.target.value } })
                  }
                />
              </div>
              <div>
                <Label>محتوى ملف Service Account JSON *</Label>
                <textarea
                  dir="ltr"
                  rows={6}
                  placeholder='{"type":"service_account","client_email":"...","private_key":"-----BEGIN PRIVATE KEY-----\n..."}'
                  value={config.googleDrive.serviceAccountJson}
                  onChange={(e) =>
                    setConfig({ ...config, googleDrive: { ...config.googleDrive, serviceAccountJson: e.target.value } })
                  }
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-mono"
                />
              </div>
            </>
          )}

          {config.provider === "ONEDRIVE" && (
            <>
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 text-xs text-blue-900 leading-6 space-y-1">
                <div><strong>خطوات الربط مع Microsoft OneDrive / SharePoint:</strong></div>
                <div>1. من Azure Portal أنشئ App Registration وأضف صلاحية التطبيق <strong>Files.ReadWrite.All</strong> (مع Admin Consent).</div>
                <div>2. انسخ <strong>Tenant ID</strong> و<strong>Client ID</strong> و<strong>Client Secret</strong> وأدخل بريد حساب OneDrive (أو Drive ID لمكتبة SharePoint).</div>
              </div>
              <div className="grid md:grid-cols-3 gap-3">
                <div>
                  <Label>Tenant ID *</Label>
                  <Input
                    dir="ltr"
                    value={config.oneDrive.tenantId}
                    onChange={(e) => setConfig({ ...config, oneDrive: { ...config.oneDrive, tenantId: e.target.value } })}
                  />
                </div>
                <div>
                  <Label>Client ID *</Label>
                  <Input
                    dir="ltr"
                    value={config.oneDrive.clientId}
                    onChange={(e) => setConfig({ ...config, oneDrive: { ...config.oneDrive, clientId: e.target.value } })}
                  />
                </div>
                <div>
                  <Label>Client Secret *</Label>
                  <Input
                    dir="ltr"
                    type="password"
                    value={config.oneDrive.clientSecret}
                    onChange={(e) => setConfig({ ...config, oneDrive: { ...config.oneDrive, clientSecret: e.target.value } })}
                  />
                </div>
              </div>
              <div className="grid md:grid-cols-3 gap-3">
                <div>
                  <Label>بريد حساب OneDrive (User Email)</Label>
                  <Input
                    dir="ltr"
                    placeholder="docs@company.onmicrosoft.com"
                    value={config.oneDrive.userPrincipalName}
                    onChange={(e) => setConfig({ ...config, oneDrive: { ...config.oneDrive, userPrincipalName: e.target.value } })}
                  />
                </div>
                <div>
                  <Label>أو Drive ID (لـ SharePoint)</Label>
                  <Input
                    dir="ltr"
                    placeholder="b!..."
                    value={config.oneDrive.driveId}
                    onChange={(e) => setConfig({ ...config, oneDrive: { ...config.oneDrive, driveId: e.target.value } })}
                  />
                </div>
                <div>
                  <Label>اسم المجلد الرئيسي</Label>
                  <Input
                    dir="ltr"
                    placeholder="SGA-Documents"
                    value={config.oneDrive.baseFolder}
                    onChange={(e) => setConfig({ ...config, oneDrive: { ...config.oneDrive, baseFolder: e.target.value } })}
                  />
                </div>
              </div>
            </>
          )}

          {config.provider === "S3" && (
            <>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-xs text-emerald-900 leading-6">
                <strong>متوافق مع:</strong> Cloudflare R2 (يوفر <strong>10 GB مجاناً</strong> بدون رسوم تحميل)، Amazon S3، Backblaze B2، Wasabi، أو MinIO الخاص بك.
              </div>
              <div className="grid md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <Label>رابط الخدمة (S3 Endpoint URL) *</Label>
                  <Input
                    dir="ltr"
                    placeholder="https://<account-id>.r2.cloudflarestorage.com"
                    value={config.s3.endpoint}
                    onChange={(e) => setConfig({ ...config, s3: { ...config.s3, endpoint: e.target.value } })}
                  />
                </div>
                <div>
                  <Label>المنطقة (Region)</Label>
                  <Input
                    dir="ltr"
                    placeholder="auto أو me-central-1"
                    value={config.s3.region}
                    onChange={(e) => setConfig({ ...config, s3: { ...config.s3, region: e.target.value } })}
                  />
                </div>
              </div>
              <div className="grid md:grid-cols-3 gap-3">
                <div>
                  <Label>اسم الحاوية (Bucket Name) *</Label>
                  <Input
                    dir="ltr"
                    placeholder="sga-documents"
                    value={config.s3.bucket}
                    onChange={(e) => setConfig({ ...config, s3: { ...config.s3, bucket: e.target.value } })}
                  />
                </div>
                <div>
                  <Label>Access Key ID *</Label>
                  <Input
                    dir="ltr"
                    value={config.s3.accessKeyId}
                    onChange={(e) => setConfig({ ...config, s3: { ...config.s3, accessKeyId: e.target.value } })}
                  />
                </div>
                <div>
                  <Label>Secret Access Key *</Label>
                  <Input
                    dir="ltr"
                    type="password"
                    value={config.s3.secretAccessKey}
                    onChange={(e) => setConfig({ ...config, s3: { ...config.s3, secretAccessKey: e.target.value } })}
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.s3.pathStyle}
                  onChange={(e) => setConfig({ ...config, s3: { ...config.s3, pathStyle: e.target.checked } })}
                  className="accent-emerald-600"
                />
                استخدام Path-Style URLs (موصى به لـ Cloudflare R2 وMinIO وBackblaze)
              </label>
            </>
          )}

          {config.provider === "WEBDAV" && (
            <>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700 leading-6">
                يعمل مباشرة مع <strong>Nextcloud</strong> و<strong>ownCloud</strong> و<strong>Box</strong> وأي خادم WebDAV سحابي.
              </div>
              <div>
                <Label>رابط مجلد WebDAV الأساسي *</Label>
                <Input
                  dir="ltr"
                  placeholder="https://cloud.yourdomain.sa/remote.php/dav/files/username/SGA"
                  value={config.webdav.baseUrl}
                  onChange={(e) => setConfig({ ...config, webdav: { ...config.webdav, baseUrl: e.target.value } })}
                />
              </div>
              <div className="grid md:grid-cols-2 gap-3">
                <div>
                  <Label>اسم المستخدم</Label>
                  <Input
                    dir="ltr"
                    value={config.webdav.username}
                    onChange={(e) => setConfig({ ...config, webdav: { ...config.webdav, username: e.target.value } })}
                  />
                </div>
                <div>
                  <Label>كلمة المرور / App Password</Label>
                  <Input
                    dir="ltr"
                    type="password"
                    value={config.webdav.password}
                    onChange={(e) => setConfig({ ...config, webdav: { ...config.webdav, password: e.target.value } })}
                  />
                </div>
              </div>
            </>
          )}

          {config.provider === "LOCAL" && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center gap-3 text-sm text-slate-700">
              <HardDrive className="h-6 w-6 text-emerald-600 shrink-0" />
              <div>
                تُحفظ المستندات حالياً في مجلد التخزين المعزول على السيرفر (<code dir="ltr">/app/data/storage/companies/...</code>). يمكنك التبديل لأي خدمة سحابية أعلاه في أي وقت.
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" disabled={busy} onClick={testConn}>
              <Plug className="h-4 w-4" /> اختبار الاتصال الآن
            </Button>
            <Button type="button" variant="emerald" disabled={busy} onClick={save}>
              <Save className="h-4 w-4" /> {busy ? "جارٍ الحفظ..." : "حفظ وتفعيل إعدادات التخزين"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
