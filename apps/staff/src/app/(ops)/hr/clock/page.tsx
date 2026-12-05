"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useFetch } from "@/lib/use-fetch";
import Link from "next/link";
import { Clock, MapPin, LogIn, LogOut, Loader2, CheckCircle2, AlertTriangle, Camera, RefreshCw, ArrowLeft } from "lucide-react";
import { FetchError } from "@/components/fetch-error";
import { formatClock, formatTime } from "@/lib/format-time";

type ClockStatus = {
  activeLog: {
    id: string;
    clock_in: string;
    outlet_id: string;
    scheduled_date: string | null;
    scheduled_end: string | null;
  } | null;
  geofence: {
    name: string;
    latitude: number;
    longitude: number;
    radius_meters: number;
  } | null;
  outletId: string | null;
};

export default function ClockPage() {
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  // Pass GPS to the status call so a multi-outlet staffer sees the geofence for
  // the outlet they're ACTUALLY at (GET picks nearest by coords), not a fallback.
  const { data: status, error: statusError, mutate } = useFetch<ClockStatus>(
    gps ? `/api/hr/clock?lat=${gps.lat}&lng=${gps.lng}` : "/api/hr/clock",
  );
  const [loading, setLoading] = useState(false);
  const [closingStale, setClosingStale] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(true);
  const [result, setResult] = useState<{ success: boolean; message: string; withinGeofence?: boolean } | null>(null);
  const [elapsed, setElapsed] = useState("");
  // Clock-OUT is a two-step, selfie-gated action: the first tap arms the camera,
  // and the deliberate selfie capture (shutter) is what actually clocks out — so a
  // reflexive double-tap can't close a shift. Clock-IN stays one tap (frictionless).
  const [clockOutArmed, setClockOutArmed] = useState(false);

  // Camera state
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const isClockedIn = !!status?.activeLog;

  // A log still open from a PREVIOUS Malaysian day is a forgotten clock-out,
  // not a live shift. Until now the page just showed "Clock Out" with a 14h
  // elapsed timer, and tapping it needed GPS at yesterday's outlet and closed
  // the shift at the tap time. Offer the same close the overnight cron does.
  const mytDate = (iso: string) => new Date(new Date(iso).getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const todayMyt = mytDate(new Date().toISOString());
  const staleLog = status?.activeLog && mytDate(status.activeLog.clock_in) < todayMyt
    ? status.activeLog
    : null;
  const staleDayLabel = staleLog
    ? new Date(mytDate(staleLog.clock_in) + "T00:00:00").toLocaleDateString("en-MY", { weekday: "short", day: "numeric", month: "short" })
    : "";
  const staleEndLabel = staleLog?.scheduled_end ? formatClock(staleLog.scheduled_end) : null;

  const closeStaleShift = useCallback(async () => {
    if (!staleLog) return;
    const at = staleEndLabel ? `at ${staleEndLabel}` : "at the rostered end";
    if (!window.confirm(`End your ${staleDayLabel} shift ${at}?\n\nIt will be paid to the rostered end with no overtime. If you worked later than that, ask your manager to fix the times instead.`)) return;
    setClosingStale(true);
    setResult(null);
    try {
      const res = await fetch("/api/hr/clock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "close_stale" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && !data.alreadyClosed) {
        setResult({ success: false, message: data.error || "Couldn't close that shift" });
        return;
      }
      const hours = data.totalHours ? ` (${data.totalHours}h)` : "";
      setResult({ success: true, message: data.alreadyClosed ? "That shift was already closed." : `${staleDayLabel} shift closed${hours}. You can clock in now.` });
      mutate();
    } catch {
      setResult({ success: false, message: "Network error" });
    } finally {
      setClosingStale(false);
    }
  }, [staleLog, staleDayLabel, staleEndLabel, mutate]);

  // Get GPS on mount
  useEffect(() => {
    if (!navigator.geolocation) {
      setGpsError("Geolocation not supported");
      setGpsLoading(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsLoading(false);
      },
      (err) => {
        setGpsError(err.message);
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }, []);

  // Start camera on mount — skip entirely if the user has no outlet (they'll
  // see the "no outlet" message instead and don't need the camera running).
  const hasOutlet = !!status?.outletId;
  useEffect(() => {
    if (status && !hasOutlet) return;
    async function startCamera() {
      try {
        // Use IDEAL resolution constraints, not exact. Many Android
        // device cameras only support standard resolutions (720p,
        // 1080p) and will reject `width: 480, height: 480` as
        // OverconstrainedError. The capturePhoto canvas crops to
        // 480x480 regardless of source resolution, so we don't need
        // the camera stream itself to match.
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width:  { ideal: 480 },
            height: { ideal: 480 },
          },
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadedmetadata = () => setCameraReady(true);
        }
      } catch (err) {
        // Surface a clearer error to the user — "Permission denied"
        // is the common failure mode (user blocked camera) and the
        // generic Error message doesn't tell them how to fix it.
        const msg = err instanceof Error
          ? (err.name === "NotAllowedError"
              ? "Camera permission denied. Allow camera access in your browser settings."
              : err.name === "NotFoundError" || err.name === "OverconstrainedError"
                ? "No front-facing camera available on this device."
                : err.name === "NotReadableError"
                  ? "Camera is already in use by another app. Close other camera apps and refresh."
                  : err.message)
          : "Camera not available";
        setCameraError(msg);
      }
    }
    startCamera();
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [status, hasOutlet]);

  // Capture photo from video feed
  const capturePhoto = useCallback(() => {
    if (!videoRef.current || !canvasRef.current) return null;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = 480;
    canvas.height = 480;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // Center-crop the video to a square (videoWidth/videoHeight may be
    // 1280x720 etc. on Android since we relaxed the constraints to
    // `ideal`). drawImage source-crop avoids horizontal squishing.
    const vw = video.videoWidth || 480;
    const vh = video.videoHeight || 480;
    const sourceSize = Math.min(vw, vh);
    const sx = (vw - sourceSize) / 2;
    const sy = (vh - sourceSize) / 2;

    // Mirror for selfie
    ctx.translate(480, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, sx, sy, sourceSize, sourceSize, 0, 0, 480, 480);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // Timestamp overlay
    const now = new Date();
    const timeStr = now.toLocaleTimeString("en-MY", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const dateStr = now.toLocaleDateString("en-MY");
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, 440, 480, 40);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 14px sans-serif";
    ctx.fillText(`${dateStr}  ${timeStr}`, 12, 464);

    return canvas.toDataURL("image/jpeg", 0.7);
  }, []);

  // Elapsed time ticker
  useEffect(() => {
    if (!status?.activeLog) { setElapsed(""); return; }
    const clockIn = new Date(status.activeLog.clock_in).getTime();
    const tick = () => {
      const diff = Date.now() - clockIn;
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      setElapsed(`${h}h ${m.toString().padStart(2, "0")}m ${s.toString().padStart(2, "0")}s`);
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [status?.activeLog]);

  // Once the shift is closed (no longer clocked in), disarm the clock-out camera.
  useEffect(() => {
    if (!isClockedIn) setClockOutArmed(false);
  }, [isClockedIn]);

  const handleClock = useCallback(async () => {
    // Capture photo first
    const photo = capturePhoto();
    setCapturedPhoto(photo);

    setLoading(true);
    setResult(null);
    try {
      const action = isClockedIn ? "clock_out" : "clock_in";
      const res = await fetch("/api/hr/clock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          latitude: gps?.lat,
          longitude: gps?.lng,
          photo,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResult({ success: false, message: data.error || "Failed" });
        setCapturedPhoto(null);
      } else {
        const hours = data.totalHours ? ` (${data.totalHours}h)` : "";
        setResult({
          success: true,
          message: action === "clock_in" ? "Clocked in!" : `Clocked out!${hours}`,
          withinGeofence: data.withinGeofence,
        });
        mutate();
      }
    } catch {
      setResult({ success: false, message: "Network error" });
      setCapturedPhoto(null);
    } finally {
      setLoading(false);
    }
  }, [isClockedIn, gps, mutate, capturePhoto]);

  const retakePhoto = () => setCapturedPhoto(null);

  // Clock-IN is a single tap. Clock-OUT is selfie-gated: the first tap only arms
  // the camera; the shutter tap (which captures the selfie) is what submits — so a
  // reflexive double-tap opens the camera but can't close the shift.
  const primaryAction = useCallback(() => {
    if (!isClockedIn) { handleClock(); return; }            // clock-in
    if (!clockOutArmed) { setClockOutArmed(true); return; } // clock-out step 1: arm camera
    handleClock();                                          // clock-out step 2: selfie = clock out
  }, [isClockedIn, clockOutArmed, handleClock]);

  // Distance to geofence
  let distanceInfo = "";
  let withinZone = false;
  if (gps && status?.geofence) {
    const R = 6371000;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(status.geofence.latitude - gps.lat);
    const dLng = toRad(status.geofence.longitude - gps.lng);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(gps.lat)) * Math.cos(toRad(status.geofence.latitude)) * Math.sin(dLng / 2) ** 2;
    const dist = Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
    withinZone = dist <= status.geofence.radius_meters;
    distanceInfo = withinZone ? "Within zone" : `${dist}m away`;
  }

  const backBtn = (
    <Link
      href="/hr"
      aria-label="Back"
      className="absolute left-2 top-3 flex h-11 w-11 items-center justify-center rounded-full text-text-2 active:bg-sunken"
    >
      <ArrowLeft className="h-5 w-5" />
    </Link>
  );

  // The status call failed (expired session, server error): without this the
  // button stayed disabled forever with no explanation.
  if (!status && statusError) {
    return (
      <div className="relative flex min-h-[80vh] flex-col items-center justify-center px-4">
        {backBtn}
        <Clock className="mb-3 h-10 w-10 text-line-ctl" />
        <h1 className="mb-4 font-heading text-xl font-semibold text-text">Clock in and out</h1>
        <div className="w-full max-w-xs">
          <FetchError error={statusError} onRetry={() => mutate()} what="the time clock" />
        </div>
      </div>
    );
  }

  // Short-circuit: staff without an assigned outlet can't use the time clock.
  // Show just the banner instead of an empty camera / stuck GPS spinner.
  if (status && !status.outletId) {
    return (
      <div className="relative flex min-h-[80vh] flex-col items-center justify-center px-4">
        {backBtn}
        <Clock className="mb-3 h-10 w-10 text-line-ctl" />
        <h1 className="mb-2 font-heading text-xl font-semibold text-text">Clock in and out</h1>
        <div className="max-w-xs rounded-xl bg-warn-soft px-5 py-3 text-center text-sm text-warn-text">
          No outlet assigned. Time clock is for outlet staff only.
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-[80vh] flex-col items-center px-4 pt-6">
      {backBtn}
      {/* Header */}
      <div className="mb-4 text-center">
        <Clock className="mx-auto mb-2 h-8 w-8 text-brand-text" />
        <h1 className="font-heading text-xl font-semibold text-text">Clock in and out</h1>
        {status?.geofence && (
          <p className="mt-0.5 text-sm text-text-3">{status.geofence.name}</p>
        )}
      </div>

      {/* GPS Status */}
      <div className={`mb-4 flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium ${
        gpsLoading ? "bg-sunken text-text-3" :
        gpsError ? "bg-danger-soft text-danger-text" :
        withinZone ? "bg-ok-soft text-ok-text" :
        "bg-warn-soft text-warn-text"
      }`}>
        {gpsLoading ? (
          <><Loader2 className="h-3 w-3 animate-spin" /> Getting location...</>
        ) : gpsError ? (
          <><AlertTriangle className="h-3 w-3" /> {gpsError}</>
        ) : withinZone ? (
          <><CheckCircle2 className="h-3 w-3" /> <MapPin className="h-3 w-3" /> {distanceInfo}</>
        ) : (
          <><AlertTriangle className="h-3 w-3" /> <MapPin className="h-3 w-3" /> {distanceInfo}</>
        )}
      </div>

      {/* Camera Preview / Captured Photo */}
      <div className="relative mb-4 h-48 w-48 overflow-hidden rounded-2xl border-2 border-line bg-black">
        {capturedPhoto ? (
          <>
            <img src={capturedPhoto} alt="Captured" className="h-full w-full object-cover" />
            <button
              onClick={retakePhoto}
              className="absolute bottom-2 right-2 rounded-full bg-black/60 p-1.5 text-white"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </>
        ) : cameraError ? (
          <div className="flex h-full w-full flex-col items-center justify-center text-text-3">
            <Camera className="mb-1 h-8 w-8" />
            <span className="text-xs">Camera unavailable</span>
          </div>
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="h-full w-full object-cover"
            style={{ transform: "scaleX(-1)" }}
          />
        )}
        <canvas ref={canvasRef} className="hidden" />
      </div>

      {/* Forgotten clock-out from a previous day */}
      {staleLog && (
        <div className="mb-4 w-full max-w-xs rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-center">
          <p className="text-sm font-semibold text-warn-text">Still clocked in from {staleDayLabel}</p>
          <p className="mt-0.5 text-xs text-warn-text">
            Looks like you forgot to clock out. End that shift {staleEndLabel ? `at ${staleEndLabel}` : "at its rostered end"} so you can clock in for today.
          </p>
          <button
            onClick={closeStaleShift}
            disabled={closingStale || loading}
            className="mt-2 inline-flex items-center gap-1 rounded-lg bg-warn px-3 py-1.5 text-xs font-semibold text-on-ink disabled:opacity-50"
          >
            {closingStale ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle2 className="h-3 w-3" />}
            End {staleDayLabel} shift{staleEndLabel ? ` at ${staleEndLabel}` : ""}
          </button>
          <p className="mt-1.5 text-[10px] text-warn-text">Worked later than that? Ask your manager to fix the times instead.</p>
        </div>
      )}

      {/* Elapsed Time (when clocked in) */}
      {isClockedIn && !staleLog && elapsed && (
        <div className="mb-4 text-center">
          <p className="text-3xl font-bold tabular-nums text-brand-text">{elapsed}</p>
          <p className="mt-0.5 text-xs text-text-3">
            Since {formatTime(status!.activeLog!.clock_in)}
          </p>
        </div>
      )}

      {/* Clock Button */}
      {/* SOFT CONTROL: clock-in is NEVER hard-blocked (a barista must never be
          locked out of starting their shift). Off-zone / no-GPS clock-ins go
          through and the server tags them for review. Clock-out still needs GPS
          to satisfy the same-outlet gate; if it's missing the server explains why. */}
      <button
        onClick={primaryAction}
        disabled={
          loading ||
          gpsLoading ||
          !status ||
          (!cameraReady && !cameraError)
        }
        className={`flex h-32 w-32 flex-col items-center justify-center rounded-full shadow-lg transition-all active:scale-95 disabled:opacity-50 ${
          isClockedIn
            ? "bg-danger text-on-ink hover:bg-danger"
            : "bg-ink text-on-ink hover:bg-ink-hover"
        }`}
      >
        {loading ? (
          <Loader2 className="h-8 w-8 animate-spin" />
        ) : isClockedIn && clockOutArmed ? (
          <>
            <Camera className="mb-1 h-8 w-8" />
            <span className="text-sm font-bold">Take selfie</span>
          </>
        ) : isClockedIn ? (
          <>
            <LogOut className="mb-1 h-8 w-8" />
            <span className="text-sm font-bold">Clock out</span>
          </>
        ) : (
          <>
            <LogIn className="mb-1 h-8 w-8" />
            <span className="text-sm font-bold">Clock in</span>
          </>
        )}
      </button>

      {/* Selfie-gated clock-out: once armed, the shutter above is the only way to
          clock out. Prompt the deliberate selfie, and offer a way to back out. */}
      {isClockedIn && clockOutArmed && !loading && (
        <>
          <p className="mt-3 text-center text-xs font-medium text-gray-600">
            Frame your face and tap <span className="font-bold">Take selfie</span> to clock out.
          </p>
          <button
            onClick={() => setClockOutArmed(false)}
            className="mt-1 text-xs font-medium text-gray-400 underline active:text-gray-600"
          >
            Cancel
          </button>
        </>
      )}

      {/* GPS warning — soft for clock-in, required for clock-out (server gate) */}
      {gpsError && (
        <p className="mt-3 text-center text-xs font-medium text-warn-text">
          {isClockedIn
            ? "Location is needed to clock out. Enable it in your browser settings, or ask your manager to clock you out."
            : "No location detected. You can still clock in, but it will be flagged for review."}
        </p>
      )}

      {/* Outside geofence — clock-in still allowed, just flagged */}
      {!isClockedIn && !gpsLoading && !gpsError && status?.geofence && !withinZone && (
        <p className="mt-3 text-center text-xs font-medium text-warn-text">
          You are {distanceInfo} from {status.geofence.name}. You can still clock in, but it will be flagged for review.
        </p>
      )}

      {/* Result feedback */}
      {result && (
        <div className={`mt-4 rounded-xl px-5 py-2.5 text-center text-sm font-medium ${
          result.success ? "bg-ok-soft text-ok-text" : "bg-danger-soft text-danger-text"
        }`}>
          {result.message}
          {result.success && result.withinGeofence === false && (
            <p className="mt-0.5 text-xs text-warn-text">Outside geofence zone</p>
          )}
        </div>
      )}

      {/* No outlet warning */}
      {status && !status.outletId && (
        <div className="mt-4 rounded-xl bg-warn-soft px-5 py-2.5 text-center text-sm text-warn-text">
          No outlet assigned. Contact your manager.
        </div>
      )}
    </div>
  );
}
