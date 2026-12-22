"use client";

import { useRef, useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PenTool, Eraser, Type } from "lucide-react";

export type SignatureValue = {
  signatureType: "DRAWN" | "TYPED";
  signatureDataUrl?: string;
  typedSignature?: string;
};

export default function SignaturePad({
  defaultSignerName,
  onChange,
  drawOnly = false,
}: {
  defaultSignerName: string;
  onChange: (val: SignatureValue | null) => void;
  drawOnly?: boolean;
}) {
  const [mode, setMode] = useState<"DRAWN" | "TYPED">("DRAWN");
  const [typed, setTyped] = useState(defaultSignerName);
  const [hasStroke, setHasStroke] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    if (mode === "TYPED") {
      onChange(typed.trim().length >= 2 ? { signatureType: "TYPED", typedSignature: typed.trim() } : null);
    } else if (!hasStroke) {
      onChange(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, typed]);

  function getPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function startDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const pt = getPoint(e);
    drawingRef.current = true;
    ctx.strokeStyle = "#0F172A";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  }

  function moveDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    if (!hasStroke) setHasStroke(true);
  }

  function endDraw() {
    if (!drawingRef.current || !canvasRef.current) return;
    drawingRef.current = false;
    setHasStroke(true);
    onChange({
      signatureType: "DRAWN",
      signatureDataUrl: canvasRef.current.toDataURL("image/png"),
    });
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
    onChange(null);
  }

  return (
    <div className="space-y-3">
      {!drawOnly && (
        <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-lg p-1">
          <button
            type="button"
            onClick={() => setMode("DRAWN")}
            className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-bold transition cursor-pointer ${
              mode === "DRAWN" ? "bg-white shadow text-emerald-700" : "text-slate-500"
            }`}
          >
            <PenTool className="h-3.5 w-3.5" /> رسم التوقيع (يدوي)
          </button>
          <button
            type="button"
            onClick={() => setMode("TYPED")}
            className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-bold transition cursor-pointer ${
              mode === "TYPED" ? "bg-white shadow text-emerald-700" : "text-slate-500"
            }`}
          >
            <Type className="h-3.5 w-3.5" /> توقيع نصي معتمد
          </button>
        </div>
      )}

      {mode === "DRAWN" ? (
        <div className="space-y-2">
          <div className="relative border-2 border-dashed border-slate-300 rounded-xl bg-white overflow-hidden">
            <canvas
              ref={canvasRef}
              width={640}
              height={190}
              onPointerDown={startDraw}
              onPointerMove={moveDraw}
              onPointerUp={endDraw}
              onPointerCancel={endDraw}
              className="w-full h-40 touch-none cursor-crosshair block"
            />
            {!hasStroke && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                ارسم توقيعك هنا بالماوس أو اللمس
              </div>
            )}
          </div>
          <div className="flex justify-between items-center text-xs text-slate-500">
            <span>يُحفظ التوقيع إلكترونياً ومرتبطاً بالبصمة الرقمية للمحضر</span>
            <Button type="button" size="sm" variant="outline" onClick={clearCanvas}>
              <Eraser className="h-3.5 w-3.5" /> مسح اللوحة
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <Input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="اكتب اسمك الكامل للتوقيع الرسمي"
          />
          <div className="border border-slate-200 rounded-xl bg-slate-50 p-5 text-center">
            <div className="text-xs text-slate-400 mb-1">معاينة التوقيع النصي المعتمد</div>
            <div className="text-2xl font-extrabold italic text-navy-800 tracking-wide">
              {typed.trim() || "—"}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
