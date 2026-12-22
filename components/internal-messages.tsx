"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label, Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { ROLE_LABEL, formatDateAr } from "@/lib/utils";
import {
  Mail,
  Send,
  Inbox,
  SendHorizontal,
  Users,
  Paperclip,
  CheckCircle2,
  XCircle,
  Reply,
  Download,
} from "lucide-react";

type MsgItem = {
  id: string;
  subject: string;
  body: string;
  createdAt: string;
  isRead: boolean;
  sender: { id: string; name: string; role: string; title?: string | null };
  group?: { id: string; name: string } | null;
  attachment?: { id: string; title: string; fileName: string } | null;
  recipients?: { id: string; name: string; role: string; isRead: boolean }[];
};

export default function InternalMessages({ companyId }: { companyId: string }) {
  const [box, setBox] = useState<"inbox" | "sent" | "group" | "compose">("inbox");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");
  const [messages, setMessages] = useState<MsgItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [contacts, setContacts] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [activeMsg, setActiveMsg] = useState<MsgItem | null>(null);

  // Compose state
  const [targetType, setTargetType] = useState<"USERS" | "GROUP">("USERS");
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([]);
  const [composeGroupId, setComposeGroupId] = useState<string>("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [parentId, setParentId] = useState<string | null>(null);
  const [attachmentId, setAttachmentId] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const q = new URLSearchParams({ companyId, box: box === "compose" ? "inbox" : box });
    if (box === "group" && selectedGroupId) q.set("groupId", selectedGroupId);
    const res = await fetch(`/api/messages?${q.toString()}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setMessages(data.messages || []);
    setUnreadCount(data.unreadCount || 0);
    setContacts(data.contacts || []);
    setGroups(data.groups || []);
  }, [companyId, box, selectedGroupId]);

  useEffect(() => {
    load();
  }, [load]);

  async function openMessage(m: MsgItem) {
    setActiveMsg(m);
    if (!m.isRead) {
      await fetch("/api/messages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: m.id }),
      });
      load();
    }
  }

  async function uploadAttachment(file: File) {
    setBusy(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("companyId", companyId);
      fd.append("category", "MESSAGE_ATTACHMENT");
      fd.append("title", `مرفق مراسلة: ${file.name}`);
      const res = await fetch("/api/documents", { method: "POST", body: fd });
      const data = await res.json();
      if (res.ok) {
        setAttachmentId(data.id);
        setAttachmentName(file.name);
      } else {
        setFeedback({ ok: false, text: data.error || "فشل رفع المرفق" });
      }
    } finally {
      setBusy(false);
    }
  }

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId,
          subject,
          body,
          recipientIds: targetType === "USERS" ? selectedRecipients : undefined,
          groupId: targetType === "GROUP" ? composeGroupId : undefined,
          attachmentId,
          parentId,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setFeedback({ ok: true, text: `تم إرسال المراسلة الداخلية بنجاح إلى (${data.recipientsCount}) مستلم داخل الشركة` });
        setSubject("");
        setBody("");
        setSelectedRecipients([]);
        setAttachmentId(null);
        setAttachmentName("");
        setParentId(null);
        setBox("sent");
        await load();
      } else {
        setFeedback({ ok: false, text: data.error || "تعذر الإرسال" });
      }
    } finally {
      setBusy(false);
    }
  }

  function startReply(m: MsgItem) {
    setTargetType("USERS");
    setSelectedRecipients([m.sender.id]);
    setSubject(m.subject.startsWith("رد:") ? m.subject : `رد: ${m.subject}`);
    setBody("");
    setParentId(m.id);
    setBox("compose");
    setActiveMsg(null);
  }

  function toggleRecipient(id: string) {
    setSelectedRecipients((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`rounded-xl p-3.5 text-sm font-semibold ${
            feedback.ok
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-red-50 text-red-700 border border-red-200"
          }`}
        >
          {feedback.ok ? <CheckCircle2 className="inline h-4 w-4 ml-1" /> : <XCircle className="inline h-4 w-4 ml-1" />}
          {feedback.text}
        </div>
      )}

      {/* شريط التنقل داخل المراسلات */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={box === "inbox" ? "default" : "outline"}
            onClick={() => { setBox("inbox"); setActiveMsg(null); }}
          >
            <Inbox className="h-4 w-4" /> الوارد
            {unreadCount > 0 && (
              <span className="bg-red-600 text-white rounded-full text-[10px] px-1.5 py-0.5 leading-none">
                {unreadCount}
              </span>
            )}
          </Button>
          <Button
            size="sm"
            variant={box === "sent" ? "default" : "outline"}
            onClick={() => { setBox("sent"); setActiveMsg(null); }}
          >
            <SendHorizontal className="h-4 w-4" /> الصادر
          </Button>
          {groups.map((g) => (
            <Button
              key={g.id}
              size="sm"
              variant={box === "group" && selectedGroupId === g.id ? "default" : "outline"}
              onClick={() => {
                setSelectedGroupId(g.id);
                setBox("group");
                setActiveMsg(null);
              }}
            >
              <Users className="h-3.5 w-3.5" /> {g.name}
            </Button>
          ))}
        </div>

        <Button
          size="sm"
          variant="emerald"
          onClick={() => {
            setBox("compose");
            setActiveMsg(null);
            setParentId(null);
          }}
        >
          <Mail className="h-4 w-4" /> مراسلة داخلية جديدة
        </Button>
      </div>

      {box === "compose" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">إرسال مراسلة داخلية بين حسابات الشركة</CardTitle>
            <CardDescription>
              مراسلات آمنة ومعزولة تماماً داخل حسابات شركتك فقط — يمكنك مراسلة شخص محدد أو مجموعة كاملة مع مرفقات محمية
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={sendMessage} className="space-y-4">
              <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-lg p-1 max-w-md">
                <button
                  type="button"
                  onClick={() => setTargetType("USERS")}
                  className={`py-2 rounded-md text-xs font-bold cursor-pointer ${
                    targetType === "USERS" ? "bg-white shadow text-emerald-700" : "text-slate-500"
                  }`}
                >
                  مراسلة حسابات محددة
                </button>
                <button
                  type="button"
                  onClick={() => setTargetType("GROUP")}
                  className={`py-2 rounded-md text-xs font-bold cursor-pointer ${
                    targetType === "GROUP" ? "bg-white shadow text-emerald-700" : "text-slate-500"
                  }`}
                >
                  مراسلة مجموعة كاملة
                </button>
              </div>

              {targetType === "USERS" ? (
                <div>
                  <Label>اختر المستلمين من حسابات شركتك *</Label>
                  {contacts.length === 0 ? (
                    <p className="text-xs text-slate-500 mt-1">لا توجد حسابات أخرى نشطة في الشركة بعد.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {contacts.map((c) => {
                        const checked = selectedRecipients.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => toggleRecipient(c.id)}
                            className={`text-xs px-3 py-1.5 rounded-full border font-semibold transition cursor-pointer ${
                              checked
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "bg-white text-slate-700 border-slate-300 hover:border-emerald-500"
                            }`}
                          >
                            {checked ? "✓ " : "+ "}
                            {c.name} ({c.title || ROLE_LABEL[c.role] || c.role})
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <Label>اختر المجموعة المستهدفة *</Label>
                  <Select value={composeGroupId} onChange={(e) => setComposeGroupId(e.target.value)} required>
                    <option value="" disabled>اختر مجموعة...</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g._count?.members || 0} عضو)
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              <div>
                <Label>الموضوع *</Label>
                <Input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  required
                  placeholder="مثال: دعوة لحضور اجتماع مجلس الإدارة القادم / استفسار حول المحضر"
                />
              </div>

              <div>
                <Label>نص المراسلة *</Label>
                <Textarea
                  rows={5}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  required
                  placeholder="اكتب رسالتك الداخلية هنا..."
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
                    <Paperclip className="h-4 w-4" /> إرفاق ملف (اختياري)
                  </Button>
                  <input
                    ref={fileRef}
                    type="file"
                    className="hidden"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.pptx"
                    onChange={(e) => e.target.files?.[0] && uploadAttachment(e.target.files[0])}
                  />
                  {attachmentName && (
                    <Badge variant="success" className="text-xs">
                      مرفق: {attachmentName}
                    </Badge>
                  )}
                </div>
                <Button type="submit" variant="emerald" disabled={busy}>
                  <Send className="h-4 w-4" /> {busy ? "جارٍ الإرسال..." : "إرسال المراسلة"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <div className="grid lg:grid-cols-3 gap-4">
          {/* قائمة الرسائل */}
          <Card className="lg:col-span-1">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">
                {box === "inbox" ? "صندوق الوارد" : box === "sent" ? "الرسائل الصادرة" : "مراسلات المجموعة"} ({messages.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 max-h-[520px] overflow-y-auto">
              {messages.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-8">لا توجد مراسلات هنا بعد.</p>
              )}
              {messages.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => openMessage(m)}
                  className={`w-full text-right rounded-xl border p-3 transition cursor-pointer ${
                    activeMsg?.id === m.id
                      ? "border-emerald-500 bg-emerald-50/50"
                      : !m.isRead
                      ? "border-amber-300 bg-amber-50/40"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`text-xs truncate ${!m.isRead ? "font-extrabold text-navy-800" : "font-semibold text-slate-700"}`}>
                      {m.sender.name}
                    </span>
                    {!m.isRead && <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />}
                  </div>
                  <div className="text-sm font-bold text-navy-800 truncate mt-0.5">{m.subject}</div>
                  <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1">
                    <span>{m.group ? `مجموعة: ${m.group.name}` : ROLE_LABEL[m.sender.role] || m.sender.role}</span>
                    <span>{formatDateAr(m.createdAt)}</span>
                  </div>
                </button>
              ))}
            </CardContent>
          </Card>

          {/* قارئ الرسالة */}
          <Card className="lg:col-span-2">
            {activeMsg ? (
              <>
                <CardHeader className="border-b border-slate-100">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{activeMsg.subject}</CardTitle>
                      <CardDescription className="mt-1">
                        من: <strong>{activeMsg.sender.name}</strong> ({activeMsg.sender.title || ROLE_LABEL[activeMsg.sender.role]}) •{" "}
                        {formatDateAr(activeMsg.createdAt)}
                        {activeMsg.group && (
                          <Badge variant="info" className="mr-2">مجموعة: {activeMsg.group.name}</Badge>
                        )}
                      </CardDescription>
                    </div>
                    {box !== "sent" && (
                      <Button size="sm" variant="emerald" onClick={() => startReply(activeMsg)}>
                        <Reply className="h-4 w-4" /> رد
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="pt-4 space-y-4">
                  <div className="text-sm leading-7 whitespace-pre-line text-slate-800 min-h-[140px]">
                    {activeMsg.body}
                  </div>

                  {activeMsg.attachment && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-navy-800">
                        <Paperclip className="h-4 w-4 text-emerald-600" />
                        {activeMsg.attachment.fileName}
                      </div>
                      <a href={`/api/documents/${activeMsg.attachment.id}?download=1`}>
                        <Button size="sm" variant="outline">
                          <Download className="h-3.5 w-3.5" /> تحميل المرفق
                        </Button>
                      </a>
                    </div>
                  )}

                  {activeMsg.recipients && activeMsg.recipients.length > 0 && (
                    <div className="border-t border-slate-100 pt-3">
                      <div className="text-xs font-bold text-slate-500 mb-2">المستلمون وحالة القراءة:</div>
                      <div className="flex flex-wrap gap-1.5">
                        {activeMsg.recipients.map((r) => (
                          <Badge key={r.id} variant={r.isRead ? "success" : "muted"} className="text-[11px]">
                            {r.name} {r.isRead ? "✓ مقروء" : "• غير مقروء"}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </>
            ) : (
              <CardContent className="py-20 text-center text-slate-400 text-sm">
                <Mail className="h-10 w-10 mx-auto mb-2 text-slate-300" />
                اختر مراسلة من القائمة لقراءتها، أو اضغط «مراسلة داخلية جديدة».
              </CardContent>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
