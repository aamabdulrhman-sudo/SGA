import "server-only";
import crypto from "crypto";

export type DemoSignSession = {
  token: string;
  signerName: string;
  roleTitle: string;
  docTitle: string;
  status: "PENDING" | "COMPLETED";
  signatureDataUrl?: string;
  saveForDemo?: boolean;
  expiresAt: number;
};

// مخزن مؤقت في الذاكرة (RAM) فقط — لا يكتب أي شيء في قاعدة البيانات ولا القرص، وتُحذف الجلسات تلقائياً خلال 10 دقائق
const globalForDemoSign = globalThis as unknown as {
  __sgaDemoSignStore?: Map<string, DemoSignSession>;
};

const store =
  globalForDemoSign.__sgaDemoSignStore ||
  (globalForDemoSign.__sgaDemoSignStore = new Map<string, DemoSignSession>());

function cleanup() {
  const now = Date.now();
  for (const [k, v] of store.entries()) {
    if (v.expiresAt <= now) store.delete(k);
  }
  // حد أقصى للذاكرة
  if (store.size > 500) {
    const keys = [...store.keys()].slice(0, store.size - 400);
    for (const k of keys) store.delete(k);
  }
}

export function createDemoSignSession(params: {
  signerName: string;
  roleTitle: string;
  docTitle: string;
}): DemoSignSession {
  cleanup();
  const token = crypto.randomBytes(24).toString("hex");
  const entry: DemoSignSession = {
    token,
    signerName: params.signerName.slice(0, 80),
    roleTitle: params.roleTitle.slice(0, 80),
    docTitle: params.docTitle.slice(0, 120),
    status: "PENDING",
    expiresAt: Date.now() + 10 * 60 * 1000,
  };
  store.set(token, entry);
  return entry;
}

export function getDemoSignSession(token: string): DemoSignSession | null {
  cleanup();
  const entry = store.get(token);
  if (!entry || entry.expiresAt <= Date.now()) {
    store.delete(token);
    return null;
  }
  return entry;
}

export function completeDemoSignSession(
  token: string,
  signatureDataUrl: string,
  saveForDemo: boolean
): DemoSignSession | null {
  const entry = getDemoSignSession(token);
  if (!entry || entry.status === "COMPLETED") return null;
  entry.status = "COMPLETED";
  entry.signatureDataUrl = signatureDataUrl;
  entry.saveForDemo = saveForDemo;
  // يُحذف من الذاكرة خلال دقيقتين بعد استلامه من شاشة الكمبيوتر
  entry.expiresAt = Math.min(entry.expiresAt, Date.now() + 2 * 60 * 1000);
  store.set(token, entry);
  return entry;
}
