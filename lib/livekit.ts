import "server-only";
import { SignJWT } from "jose";
import { isStaff, isGroupSecretary, type SessionData } from "./auth";

export const LIVEKIT_API_KEY = (process.env.LIVEKIT_API_KEY || "").trim();
export const LIVEKIT_API_SECRET = (process.env.LIVEKIT_API_SECRET || "").trim();

function configuredPublicUrl() {
  return (process.env.LIVEKIT_PUBLIC_URL || process.env.LIVEKIT_URL || "").trim().replace(/\/$/, "");
}

function internalApiUrl() {
  const explicit = (process.env.LIVEKIT_INTERNAL_URL || "").trim();
  if (explicit) {
    return explicit.replace(/^wss:\/\//i, "https://").replace(/^ws:\/\//i, "http://").replace(/\/$/, "");
  }
  const pub = configuredPublicUrl();
  if (/^wss?:\/\//i.test(pub)) {
    return pub.replace(/^wss:\/\//i, "https://").replace(/^ws:\/\//i, "http://");
  }
  if (/^https?:\/\//i.test(pub)) {
    return pub;
  }
  return "http://livekit:7880";
}

/** هل الاجتماع/البث الداخلي مفعّل في هذه النسخة؟ */
export function livekitEnabled() {
  return !!(LIVEKIT_API_KEY && LIVEKIT_API_SECRET);
}

/** اسم الغرفة معزول بمعرّف الشركة والاجتماع معاً لمنع أي تداخل بين الشركات */
export function roomNameFor(companyId: string, assemblyId: string) {
  return `co-${companyId}-mtg-${assemblyId}`;
}

/** عنوان خادم البث للاتصال من المتصفح */
export function publicWsUrl(req: { headers: { get(name: string): string | null } }) {
  const pub = configuredPublicUrl();
  if (pub) {
    return pub.replace(/^https:\/\//i, "wss://").replace(/^http:\/\//i, "ws://");
  }
  const proto = req.headers.get("x-forwarded-proto") || "http";
  const host = req.headers.get("host") || "localhost:3000";
  const hostname = host.split(":")[0];
  return `${proto === "https" ? "wss" : "ws"}://${hostname}:7880`;
}

function secret() {
  return new TextEncoder().encode(LIVEKIT_API_SECRET);
}

/**
 * إنشاء رمز دخول غرفة الاجتماع الأون لاين:
 * - في وضع INTERACTIVE: جميع المشاركين المخوّلين في الاجتماع يمكنهم فتح الكاميرا والمايك ومشاركة الشاشة.
 * - في وضع BROADCAST: فريق إدارة الاجتماع (المذيع) ينشر، والحضور يشاهدون فقط.
 */
export async function createJoinToken(
  companyId: string,
  assemblyId: string,
  meetingMode: string,
  session: SessionData
) {
  const isHost = isStaff(session.role) || isGroupSecretary(session.role);
  const canPublish = meetingMode === "INTERACTIVE" ? true : isHost;
  const identity = isHost
    ? `host-${session.userId || session.identifier}`
    : session.userId
    ? `usr-${session.userId}`
    : session.role === "SHAREHOLDER"
    ? `shr-${session.shareholderId}`
    : `pxy-${session.proxyIds?.[0] || session.identifier}`;

  const now = Math.floor(Date.now() / 1000);
  return await new SignJWT({
    video: {
      roomJoin: true,
      room: roomNameFor(companyId, assemblyId),
      canPublish,
      canSubscribe: true,
      canPublishData: true,
    },
    metadata: JSON.stringify({ role: session.role, companyId }),
    iss: LIVEKIT_API_KEY,
    sub: identity,
    name: session.name,
    nbf: now - 10,
    exp: now + 60 * 60 * 12,
  })
    .setProtectedHeader({ alg: "HS256" })
    .sign(secret());
}

async function serviceToken(room: string) {
  const now = Math.floor(Date.now() / 1000);
  return await new SignJWT({
    video: { room, roomList: true, roomAdmin: true },
    iss: LIVEKIT_API_KEY,
    sub: "sga-room-service",
    nbf: now - 10,
    exp: now + 120,
  })
    .setProtectedHeader({ alg: "HS256" })
    .sign(secret());
}

async function roomService<T = any>(
  room: string,
  method: string,
  body: Record<string, unknown>
): Promise<T | null> {
  try {
    const token = await serviceToken(room);
    const res = await fetch(`${internalApiUrl()}/twirp/livekit.RoomService/${method}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ room, ...body }),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export type LiveStatus = {
  internalLive: boolean;
  meetingMode: string;
  hostOnline: boolean;
  participants: number;
};

/** حالة الاجتماع الأون لاين (هل المذيع/المشاركون متصلون + عدد الحضور) */
export async function getLiveStatus(
  companyId: string,
  assemblyId: string,
  internalLive: boolean,
  meetingMode: string
): Promise<LiveStatus> {
  const room = roomNameFor(companyId, assemblyId);
  const res = await roomService<{ participants?: any[] } | any[]>(room, "ListParticipants", {});
  const list = Array.isArray(res) ? res : Array.isArray(res?.participants) ? res.participants : [];
  return {
    internalLive,
    meetingMode,
    hostOnline: list.some(
      (p) => typeof p.identity === "string" && (p.identity.startsWith("host-") || meetingMode === "INTERACTIVE")
    ),
    participants: list.length,
  };
}

/** إنهاء غرفة الاجتماع الأون لاين */
export async function endLiveRoom(companyId: string, assemblyId: string) {
  await roomService(roomNameFor(companyId, assemblyId), "DeleteRoom", {});
}
