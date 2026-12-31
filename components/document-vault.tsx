"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label, Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import { DOCUMENT_CATEGORY_LABEL, formatDateAr } from "@/lib/utils";
import {
  FolderLock,
  Upload,
  Download,
  ExternalLink,
  Trash2,
  CheckCircle2,
  XCircle,
  FileText,
  Link2,
} from "lucide-react";

type DocRow = {
  id: string;
  category: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedByName: string;
  createdAt: string;
  assembly?: { id: string; title: string } | null;
};

function formatBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

export default function DocumentVault({
  companyId,
  assemblyId,
  canManage,
}: {
  companyId: string;
  assemblyId?: string;
  canManage: boolean;
}) {
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(assemblyId ? "MEETING_DOC" : "GOVERNANCE");
  const [uploadMode, setUploadMode] = useState<"FILE" | "LINK">("FILE");
  const [externalUrl, setExternalUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const q = new URLSearchParams({ companyId });
    if (assemblyId) q.set("assemblyId", assemblyId);
    if (categoryFilter) q.set("category", categoryFilter);
    const res = await fetch(`/api/documents?${q.toString()}`, { cache: "no-store" });
    const data = await res.json();
    if (data.ok) setDocs(data.documents);
  }, [companyId, assemblyId, categoryFilter]);

  useEffect(() => {
    load();
  }, [load]);

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    const fd = new FormData();
    fd.append("companyId", companyId);
    fd.append("category", assemblyId ? "MEETING_DOC" : category);
    if (assemblyId) fd.append("assemblyId", assemblyId);

    if (uploadMode === "LINK") {
      if (!externalUrl.trim()) return setMsg({ ok: false, text: "أدخل رابط المستند السحابي (Google Drive / OneDrive)" });
      fd.append("externalUrl", externalUrl.trim());
      fd.append("title", title.trim() || "مستند سحابي");
    } else {
      const file = fileRef.current?.files?.[0];
      if (!file) return setMsg({ ok: false, text: "اختر ملفاً للرفع أولاً" });
      fd.append("file", file);
      fd.append("title", title.trim() || file.name);
    }

    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/documents", { method: "POST", body: fd });
      const data = await res.json();
      if (res.ok) {
        setMsg({
          ok: true,
          text: uploadMode === "LINK" ? "تم ربط المستند السحابي داخل خزنة الشركة بنجاح" : "تم حفظ المستند داخل خزنة الشركة المعزولة بنجاح",
        });
        setTitle("");
        setExternalUrl("");
        if (fileRef.current) fileRef.current.value = "";
        await load();
      } else {
        setMsg({ ok: false, text: data.error || "فشل حفظ المستند" });
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove(doc: DocRow) {
    if (!confirm(`حذف المستند "${doc.title}" نهائياً؟`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/documents/${doc.id}`, { method: "DELETE" });
      if (res.ok) {
        setMsg({ ok: true, text: `تم حذف المستند: ${doc.title}` });
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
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

      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FolderLock className="h-5 w-5 text-emerald-600" />
              {assemblyId ? "رفع مرفقات ومستندات الاجتماع" : "رفع مستند إلى خزنة الشركة المعزولة"}
            </CardTitle>
            <CardDescription>
              تُحفظ جميع المستندات في مسار خاص معزول لهذه الشركة — لا يمكن لأي شركة أخرى أو زائر غير مصرح له الوصول إليها
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={uploadMode === "FILE" ? "emerald" : "outline"}
                onClick={() => setUploadMode("FILE")}
              >
                <Upload className="h-3.5 w-3.5" /> رفع ملف (يُحفظ في التخزين السحابي المربوط)
              </Button>
              <Button
                type="button"
                size="sm"
                variant={uploadMode === "LINK" ? "emerald" : "outline"}
                onClick={() => setUploadMode("LINK")}
              >
                <Link2 className="h-3.5 w-3.5" /> ربط رابط سحابي (Google Drive / OneDrive)
              </Button>
            </div>
            <form onSubmit={upload} className="grid md:grid-cols-4 gap-3 items-end">
              <div>
                <Label>عنوان المستند *</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثال: النظام الأساس / القوائم المالية 2026"
                  required
                />
              </div>
              {!assemblyId && (
                <div>
                  <Label>التصنيف</Label>
                  <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value="GOVERNANCE">وثائق الحوكمة والنظام الأساس</option>
                    <option value="FINANCIAL">القوائم والتقارير المالية</option>
                    <option value="MEETING_DOC">مرفقات الاجتماعات</option>
                    <option value="MINUTES">محاضر الاجتماعات</option>
                  </Select>
                </div>
              )}
              {uploadMode === "FILE" ? (
                <div>
                  <Label>الملف (PDF, Word, Excel, صور)</Label>
                  <input
                    ref={fileRef}
                    type="file"
                    required
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.pptx,.csv"
                    className="block w-full text-xs border border-slate-300 rounded-lg p-2 bg-white"
                  />
                </div>
              ) : (
                <div>
                  <Label>رابط المستند (https://...)</Label>
                  <Input
                    dir="ltr"
                    type="url"
                    required
                    value={externalUrl}
                    onChange={(e) => setExternalUrl(e.target.value)}
                    placeholder="https://drive.google.com/... أو https://1drv.ms/..."
                  />
                </div>
              )}
              <Button type="submit" variant="emerald" disabled={busy}>
                {uploadMode === "LINK" ? <Link2 className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
                {busy ? "جارٍ الحفظ..." : uploadMode === "LINK" ? "ربط في الخزنة" : "حفظ في الخزنة"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText className="h-5 w-5 text-emerald-600" />
                {assemblyId ? `مستندات الاجتماع (${docs.length})` : `خزنة مستندات الشركة (${docs.length})`}
              </CardTitle>
              <CardDescription>جميع التنزيلات محمية بالجلسة ومقيدة بمستخدمي هذه الشركة فقط</CardDescription>
            </div>
            {!assemblyId && (
              <Select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-52"
              >
                <option value="">جميع التصنيفات</option>
                <option value="GOVERNANCE">وثائق الحوكمة والنظام الأساس</option>
                <option value="FINANCIAL">القوائم والتقارير المالية</option>
                <option value="MEETING_DOC">مرفقات الاجتماعات</option>
                <option value="MINUTES">محاضر الاجتماعات</option>
                <option value="PROXY">مستندات التوكيل</option>
              </Select>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>المستند</TableHead>
                <TableHead>التصنيف</TableHead>
                <TableHead>الحجم</TableHead>
                <TableHead>رُفع بواسطة</TableHead>
                <TableHead>التاريخ</TableHead>
                <TableHead>إجراءات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {docs.map((d) => (
                <TableRow key={d.id}>
                  <TableCell>
                    <div className="font-bold text-sm">{d.title}</div>
                    <div className="text-[11px] text-slate-400" dir="ltr">{d.fileName}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="info">{DOCUMENT_CATEGORY_LABEL[d.category] || d.category}</Badge>
                  </TableCell>
                  <TableCell dir="ltr" className="text-xs">
                    {d.mimeType === "text/uri-list" ? "رابط سحابي" : formatBytes(d.sizeBytes)}
                  </TableCell>
                  <TableCell className="text-xs">{d.uploadedByName}</TableCell>
                  <TableCell className="text-xs text-slate-500">{formatDateAr(d.createdAt)}</TableCell>
                  <TableCell>
                    <div className="flex gap-1.5">
                      <a href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer">
                        <Button size="sm" variant="outline" title="معاينة">
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Button>
                      </a>
                      <a href={`/api/documents/${d.id}?download=1`}>
                        <Button size="sm" variant="outline" title="تحميل">
                          <Download className="h-3.5 w-3.5" />
                        </Button>
                      </a>
                      {canManage && (
                        <Button size="sm" variant="destructive" disabled={busy} onClick={() => remove(d)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {docs.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-slate-500 py-8">
                    لا توجد مستندات محفوظة بعد.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
