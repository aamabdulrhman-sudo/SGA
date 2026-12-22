"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  Room,
  RoomEvent,
  Track,
  type RemoteParticipant,
  type RemoteTrack,
} from "livekit-client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import LiveChat from "@/components/live-chat";
import LiveStream from "@/components/live-stream";
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  MonitorUp,
  Radio,
  Users,
  PhoneOff,
  PhoneCall,
  MessageSquare,
} from "lucide-react";

type StatusDto = {
  enabled: boolean;
  internalLive?: boolean;
  meetingMode?: string;
  hostOnline?: boolean;
  participants?: number;
};

type RemoteTile = {
  identity: string;
  name: string;
  videoTrack?: RemoteTrack | null;
  screenTrack?: RemoteTrack | null;
  audioTrack?: RemoteTrack | null;
};

function ParticipantVideoTile({ tile }: { tile: RemoteTile }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const activeVideo = tile.screenTrack || tile.videoTrack;

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !activeVideo) return;
    activeVideo.attach(el);
    return () => {
      try {
        activeVideo.detach(el);
      } catch {
        /* ignore */
      }
    };
  }, [activeVideo]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !tile.audioTrack) return;
    tile.audioTrack.attach(el);
    return () => {
      try {
        tile.audioTrack?.detach(el);
      } catch {
        /* ignore */
      }
    };
  }, [tile.audioTrack]);

  return (
    <div className="relative rounded-xl overflow-hidden bg-slate-900 border border-white/10 aspect-video flex items-center justify-center">
      {activeVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          className={`w-full h-full ${tile.screenTrack ? "object-contain bg-black" : "object-cover"}`}
        />
      ) : (
        <div className="flex flex-col items-center gap-2 text-white/70">
          <div className="w-12 h-12 rounded-full bg-emerald-600/30 border border-emerald-500/40 flex items-center justify-center font-extrabold text-lg text-emerald-300">
            {tile.name.slice(0, 1)}
          </div>
          <span className="text-xs font-semibold">{tile.name}</span>
        </div>
      )}
      <audio ref={audioRef} autoPlay className="hidden" />
      <div className="absolute bottom-2 right-2 bg-black/70 text-white text-[11px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1.5">
        <span>{tile.name}</span>
        {tile.screenTrack && <span className="text-emerald-300">• مشاركة شاشة</span>}
      </div>
    </div>
  );
}

/**
 * غرفة الاجتماع الأون لاين داخل المنصة:
 * - وضع INTERACTIVE: اجتماع تفاعلي صوت وصورة ومشاركة شاشة لجميع المشاركين المخوّلين داخل الشركة.
 * - وضع BROADCAST: بث مباشر من فريق إدارة الاجتماع ويشاهده الحضور مع الدردشة اللحظية.
 * - يدعم أيضاً رابط اجتماع خارجي (Zoom / Teams / YouTube) كخيار إضافي أو بديل.
 */
export default function OnlineMeetingRoom({
  assemblyId,
  meetingMode,
  internalLive,
  streamUrl,
  viewerRole,
  viewerName,
  isHost = false,
}: {
  assemblyId: string;
  meetingMode: string;
  internalLive: boolean;
  streamUrl?: string | null;
  viewerRole: string;
  viewerName: string;
  isHost?: boolean;
}) {
  const canPublish = meetingMode === "INTERACTIVE" || isHost;
  const [status, setStatus] = useState<StatusDto | null>(null);
  const [connected, setConnected] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [chatVisible, setChatVisible] = useState(true);
  const [remoteTiles, setRemoteTiles] = useState<RemoteTile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const roomRef = useRef<Room | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);

  const pollStatus = useCallback(async () => {
    try {
      const res = await fetch(`/api/livekit/status?assemblyId=${assemblyId}`, { cache: "no-store" });
      if (res.ok) setStatus(await res.json());
    } catch {
      /* ignore */
    }
  }, [assemblyId]);

  useEffect(() => {
    pollStatus();
    const t = setInterval(pollStatus, 7000);
    return () => clearInterval(t);
  }, [pollStatus]);

  useEffect(() => {
    return () => {
      roomRef.current?.disconnect();
      roomRef.current = null;
    };
  }, []);

  const syncRemotes = useCallback((room: Room) => {
    const tiles: RemoteTile[] = [];
    for (const p of room.remoteParticipants.values()) {
      const camPub = p.getTrackPublication(Track.Source.Camera);
      const screenPub = p.getTrackPublication(Track.Source.ScreenShare);
      const micPub = p.getTrackPublication(Track.Source.Microphone);
      tiles.push({
        identity: p.identity,
        name: p.name || p.identity,
        videoTrack: camPub?.isSubscribed ? camPub.track : null,
        screenTrack: screenPub?.isSubscribed ? screenPub.track : null,
        audioTrack: micPub?.isSubscribed ? micPub.track : null,
      });
    }
    setRemoteTiles(tiles);
  }, []);

  function attachLocalVideo(room: Room) {
    const pub =
      room.localParticipant.getTrackPublication(Track.Source.ScreenShare) ||
      room.localParticipant.getTrackPublication(Track.Source.Camera);
    if (pub?.videoTrack && localVideoRef.current) {
      pub.videoTrack.attach(localVideoRef.current);
    }
  }

  async function joinRoom(withCam: boolean, withMic: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/livekit/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assemblyId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر الاتصال بغرفة الاجتماع");

      const room = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = room;

      const refresh = () => syncRemotes(room);
      room.on(RoomEvent.ParticipantConnected, refresh);
      room.on(RoomEvent.ParticipantDisconnected, refresh);
      room.on(RoomEvent.TrackSubscribed, refresh);
      room.on(RoomEvent.TrackUnsubscribed, refresh);
      room.on(RoomEvent.LocalTrackPublished, (pub) => {
        if (pub.source === Track.Source.Camera) setCamOn(true);
        if (pub.source === Track.Source.Microphone) setMicOn(true);
        if (pub.source === Track.Source.ScreenShare) setScreenOn(true);
        attachLocalVideo(room);
      });
      room.on(RoomEvent.LocalTrackUnpublished, (pub) => {
        if (pub.source === Track.Source.Camera) setCamOn(false);
        if (pub.source === Track.Source.Microphone) setMicOn(false);
        if (pub.source === Track.Source.ScreenShare) setScreenOn(false);
        attachLocalVideo(room);
      });
      room.on(RoomEvent.Disconnected, () => {
        setConnected(false);
        setCamOn(false);
        setMicOn(false);
        setScreenOn(false);
        setRemoteTiles([]);
      });

      await room.connect(data.wsUrl, data.token);
      setConnected(true);
      syncRemotes(room);
      await pollStatus();

      if (canPublish && withCam) {
        try {
          await room.localParticipant.setCameraEnabled(true);
        } catch {
          setError("تعذر فتح الكاميرا — يمكنك المتابعة بالصوت أو التحقق من صلاحيات المتصفح");
        }
      }
      if (canPublish && withMic) {
        try {
          await room.localParticipant.setMicrophoneEnabled(true);
        } catch {
          setError("تعذر تفعيل المايكروفون — تحقق من صلاحيات المتصفح");
        }
      }
    } catch (e: any) {
      setError(e?.message || "تعذر الانضمام للاجتماع الأون لاين — تأكد من تشغيل خادم البث LiveKit");
      roomRef.current = null;
    } finally {
      setBusy(false);
    }
  }

  async function leaveRoom() {
    roomRef.current?.disconnect();
    roomRef.current = null;
    setConnected(false);
    setCamOn(false);
    setMicOn(false);
    setScreenOn(false);
    setRemoteTiles([]);
    await pollStatus();
  }

  async function toggleCam() {
    if (!roomRef.current || !canPublish) return;
    setBusy(true);
    try {
      await roomRef.current.localParticipant.setCameraEnabled(!camOn);
    } finally {
      setBusy(false);
    }
  }

  async function toggleMic() {
    if (!roomRef.current || !canPublish) return;
    setBusy(true);
    try {
      await roomRef.current.localParticipant.setMicrophoneEnabled(!micOn);
    } finally {
      setBusy(false);
    }
  }

  async function toggleScreen() {
    if (!roomRef.current || !canPublish) return;
    setBusy(true);
    try {
      await roomRef.current.localParticipant.setScreenShareEnabled(!screenOn);
    } finally {
      setBusy(false);
    }
  }

  const livekitReady = status?.enabled !== false;

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-xl p-3.5 text-sm font-semibold bg-red-50 text-red-700 border border-red-200">
          {error}
        </div>
      )}

      {/* شريط حالة غرفة الاجتماع الأون لاين */}
      <div className="bg-navy-800 text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {connected ? (
            <Badge className="bg-red-600 flex items-center gap-1.5 py-1">
              <Radio className="h-3.5 w-3.5 animate-pulse" /> متصل الآن بالاجتماع
            </Badge>
          ) : (
            <Badge className="bg-white/15 text-white">غرفة الاجتماع الأون لاين</Badge>
          )}
          <Badge variant="info">
            {meetingMode === "INTERACTIVE" ? "اجتماع تفاعلي (صوت وصورة)" : "بث مباشر"}
          </Badge>
          <Badge className="bg-emerald-600/30 text-emerald-200 border border-emerald-500/30 flex items-center gap-1">
            <Users className="h-3.5 w-3.5" />
            {connected ? remoteTiles.length + 1 : status?.participants ?? 0} داخل الغرفة
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!connected ? (
            internalLive && livekitReady ? (
              <>
                {canPublish ? (
                  <>
                    <Button size="sm" variant="emerald" disabled={busy} onClick={() => joinRoom(true, true)}>
                      <Video className="h-4 w-4" /> انضمام بالكاميرا والمايك
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="bg-white/10 text-white border-white/20 hover:bg-white/20"
                      disabled={busy}
                      onClick={() => joinRoom(false, true)}
                    >
                      <Mic className="h-4 w-4" /> انضمام بالصوت فقط
                    </Button>
                  </>
                ) : (
                  <Button size="sm" variant="emerald" disabled={busy} onClick={() => joinRoom(false, false)}>
                    <PhoneCall className="h-4 w-4" /> الانضمام لمشاهدة البث
                  </Button>
                )}
              </>
            ) : null
          ) : (
            <>
              {canPublish && (
                <>
                  <Button
                    size="sm"
                    variant={camOn ? "secondary" : "outline"}
                    className={camOn ? "" : "bg-white/10 text-white border-white/20"}
                    disabled={busy}
                    onClick={toggleCam}
                  >
                    {camOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                    {camOn ? "إيقاف الكاميرا" : "تشغيل الكاميرا"}
                  </Button>
                  <Button
                    size="sm"
                    variant={micOn ? "secondary" : "outline"}
                    className={micOn ? "" : "bg-white/10 text-white border-white/20"}
                    disabled={busy}
                    onClick={toggleMic}
                  >
                    {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                    {micOn ? "كتم المايك" : "تفعيل المايك"}
                  </Button>
                  <Button
                    size="sm"
                    variant={screenOn ? "emerald" : "outline"}
                    className={screenOn ? "" : "bg-white/10 text-white border-white/20"}
                    disabled={busy}
                    onClick={toggleScreen}
                  >
                    <MonitorUp className="h-4 w-4" />
                    {screenOn ? "إيقاف الشاشة" : "مشاركة الشاشة"}
                  </Button>
                </>
              )}
              <Button size="sm" variant="destructive" onClick={leaveRoom}>
                <PhoneOff className="h-4 w-4" /> مغادرة الغرفة
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="outline"
            className="bg-white/10 text-white border-white/20 hover:bg-white/20"
            onClick={() => setChatVisible(!chatVisible)}
          >
            <MessageSquare className="h-4 w-4" /> {chatVisible ? "إخفاء الدردشة" : "الدردشة"}
          </Button>
        </div>
      </div>

      {/* شبكة الفيديو + الدردشة */}
      <div className={`grid gap-4 ${chatVisible ? "lg:grid-cols-3" : "grid-cols-1"}`}>
        <div className={chatVisible ? "lg:col-span-2 space-y-4" : "space-y-4"}>
          {internalLive && livekitReady ? (
            connected ? (
              <div
                className={`grid gap-3 ${
                  remoteTiles.length + (canPublish ? 1 : 0) <= 1
                    ? "grid-cols-1"
                    : remoteTiles.length + (canPublish ? 1 : 0) <= 4
                    ? "grid-cols-1 sm:grid-cols-2"
                    : "grid-cols-2 md:grid-cols-3"
                }`}
              >
                {canPublish && (
                  <div className="relative rounded-xl overflow-hidden bg-slate-900 border-2 border-emerald-500/60 aspect-video flex items-center justify-center">
                    {camOn || screenOn ? (
                      <video
                        ref={localVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className={`w-full h-full ${screenOn ? "object-contain bg-black" : "object-cover -scale-x-100"}`}
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-white/70">
                        <div className="w-12 h-12 rounded-full bg-emerald-600 flex items-center justify-center font-extrabold text-lg text-white">
                          {viewerName.slice(0, 1)}
                        </div>
                        <span className="text-xs font-semibold">أنت ({viewerName})</span>
                      </div>
                    )}
                    <div className="absolute bottom-2 right-2 bg-emerald-700/90 text-white text-[11px] font-bold px-2.5 py-1 rounded-full">
                      أنت • {micOn ? "المايك مفعل" : "مكتوم"}
                    </div>
                  </div>
                )}

                {remoteTiles.map((tile) => (
                  <ParticipantVideoTile key={tile.identity} tile={tile} />
                ))}

                {!canPublish && remoteTiles.length === 0 && (
                  <div className="rounded-xl bg-slate-900 text-white/70 aspect-video flex flex-col items-center justify-center gap-2 p-6 text-center">
                    <Video className="h-9 w-9 text-emerald-400" />
                    <p className="text-sm font-semibold">متصل بالغرفة — بانتظار بدء المذيع أو المشاركين</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl bg-gradient-to-br from-navy-800 to-slate-900 text-white p-10 text-center space-y-4 border border-slate-700">
                <div className="w-16 h-16 rounded-2xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center mx-auto">
                  <Video className="h-8 w-8 text-emerald-400" />
                </div>
                <div>
                  <h3 className="font-extrabold text-lg">قاعة الاجتماع الأون لاين جاهزة</h3>
                  <p className="text-sm text-slate-300 mt-1 max-w-lg mx-auto">
                    {meetingMode === "INTERACTIVE"
                      ? "غرفة اجتماع تفاعلية خاصة ومعزولة لشركتك — يمكنك المشاركة بالصوت والصورة ومشاركة الشاشة والتصويت مباشرة من داخل المنصة."
                      : "غرفة بث مباشر خاصة بشركتك — شاهد الاجتماع وشارك استفساراتك في الدردشة."}
                  </p>
                </div>
                <div className="flex justify-center flex-wrap gap-2">
                  {canPublish ? (
                    <>
                      <Button variant="emerald" disabled={busy} onClick={() => joinRoom(true, true)}>
                        <Video className="h-4 w-4" /> دخول الاجتماع بالكاميرا والمايك
                      </Button>
                      <Button
                        variant="outline"
                        className="bg-white/10 text-white border-white/25 hover:bg-white/20"
                        disabled={busy}
                        onClick={() => joinRoom(false, true)}
                      >
                        <Mic className="h-4 w-4" /> دخول بالصوت فقط
                      </Button>
                    </>
                  ) : (
                    <Button variant="emerald" disabled={busy} onClick={() => joinRoom(false, false)}>
                      <PhoneCall className="h-4 w-4" /> الانضمام للبث المباشر
                    </Button>
                  )}
                </div>
              </div>
            )
          ) : (
            !streamUrl && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-5 text-sm text-amber-900 leading-6">
                <strong>الاجتماع الأون لاين الداخلي (LiveKit) غير مفعّل حالياً على الخادم.</strong>
                يمكن لمدير الشركة أو أمين السر إضافة رابط اجتماع خارجي (Zoom / Microsoft Teams / YouTube) من إعدادات الاجتماع، أو تفعيل خدمة LiveKit المرفقة في Docker.
              </div>
            )
          )}

          {streamUrl && <LiveStream streamUrl={streamUrl} />}
        </div>

        {chatVisible && (
          <LiveChat
            assemblyId={assemblyId}
            viewerRole={viewerRole}
            viewerName={viewerName}
            title="دردشة الاجتماع والمداخلات"
            className="h-[460px]"
          />
        )}
      </div>
    </div>
  );
}
