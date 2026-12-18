"use client";

import { useState, useRef, use } from "react";
import Link from "next/link";
import { useGoBack } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CameraCaptureModal } from "@/components/camera-capture-modal";
import {
  ArrowLeft, CheckCircle2, Circle, Loader2, MessageSquare, Clock,
  Camera, X, Image as ImageIcon, RotateCcw,
} from "lucide-react";
import { useFetch } from "@/lib/use-fetch";
import { sessionExpiryHandled } from "@/lib/session-expiry";
import { formatTime } from "@/lib/format-time";

/* eslint-disable @next/next/no-img-element */

type ChecklistItem = {
  id: string;
  stepNumber: number;
  title: string;
  description: string | null;
  photoRequired: boolean;
  isCompleted: boolean;
  completedBy: { id: string; name: string } | null;
  completedAt: string | null;
  notes: string | null;
  photoUrl: string | null;
};

type ChecklistDetail = {
  id: string;
  date: string;
  shift: "OPENING" | "MIDDAY" | "CLOSING";
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED";
  sop: { id: string; title: string; description: string | null; content: string | null; category: { name: string } };
  outlet: { id: string; code: string; name: string };
  assignedTo: { id: string; name: string } | null;
  completedBy: { id: string; name: string } | null;
  completedAt: string | null;
  notes: string | null;
  items: ChecklistItem[];
};

const SHIFT_LABELS: Record<string, string> = { OPENING: "Opening", MIDDAY: "Midday", CLOSING: "Closing" };
const STATUS_COLORS: Record<string, string> = {
  PENDING: "bg-warn-soft text-warn-text",
  IN_PROGRESS: "bg-info-soft text-info-text",
  COMPLETED: "bg-ok-soft text-ok-text",
};

export default function ChecklistDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const goBack = useGoBack("/checklists");
  const { id } = use(params);
  const { data: checklist, isLoading, mutate } = useFetch<ChecklistDetail>(`/api/checklists/${id}`);
  const [uploadingItem, setUploadingItem] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState<string | null>(null);
  const [noteText, setNoteText] = useState("");
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const activeItemRef = useRef<string | null>(null);
  const [cameraOpenForItem, setCameraOpenForItem] = useState<string | null>(null);

  const toggleItem = async (item: ChecklistItem) => {
    if (!item.isCompleted && item.photoRequired && !item.photoUrl) {
      alert("Photo is required for this step. Please take a photo first.");
      handlePhotoClick(item.id);
      return;
    }

    // Optimistic update — instantly toggle UI
    const newCompleted = !item.isCompleted;
    mutate((prev: ChecklistDetail | undefined) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((i) =>
          i.id === item.id ? { ...i, isCompleted: newCompleted } : i
        ),
      };
    }, false);

    // Fire and forget — update server in background
    fetch(`/api/checklists/${id}/items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isCompleted: newCompleted }),
    }).then((res) => {
      // Either way we re-read the server, which reverts an optimistic tick the
      // server rejected. Only the failure needs saying out loud — a silently
      // un-ticking step reads as a UI glitch, and the staffer walks away
      // believing the step is done.
      mutate();
      if (!res.ok && !sessionExpiryHandled()) {
        alert("Couldn't save that tick. Check your connection and try again.");
      }
    });
  };

  const saveNote = async (itemId: string) => {
    setNotesOpen(null);
    setNoteText("");
    // Optimistic
    mutate((prev: ChecklistDetail | undefined) => {
      if (!prev) return prev;
      return { ...prev, items: prev.items.map((i) => i.id === itemId ? { ...i, notes: noteText } : i) };
    }, false);
    const res = await fetch(`/api/checklists/${id}/items/${itemId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes: noteText }),
    });
    mutate();
    if (!res.ok && !sessionExpiryHandled()) {
      alert("Note not saved. Check your connection and try again.");
    }
  };

  const handlePhotoClick = (itemId: string) => {
    activeItemRef.current = itemId;
    setCameraOpenForItem(itemId);
  };

  const handleDeletePhoto = async (itemId: string) => {
    if (!window.confirm("Remove this photo? The item will be un-checked if it was auto-ticked.")) return;
    setUploadingItem(itemId);
    try {
      const res = await fetch(`/api/checklists/${id}/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoUrl: null }),
      });
      mutate();
      if (!res.ok && !sessionExpiryHandled()) {
        alert("Couldn't remove that photo. Check your connection and try again.");
      }
    } finally {
      setUploadingItem(null);
    }
  };

  // Upload a captured photo blob and attach it to the active checklist item
  const handleCameraCapture = async (blob: Blob) => {
    const itemId = activeItemRef.current;
    if (!itemId) return;

    setUploadingItem(itemId);
    try {
      const file = new File([blob], `checklist-${itemId}-${Date.now()}.jpg`, { type: "image/jpeg" });
      const formData = new FormData();
      formData.append("file", file);

      const uploadRes = await fetch("/api/upload", { method: "POST", body: formData });
      // A 401 here means the shift session expired while the app sat open. The
      // watchdog in lib/session-expiry is already bouncing to /login — an alert
      // reading "Unauthorized" was the dead end this whole path is fixing.
      if (sessionExpiryHandled()) return;
      const uploadData = await uploadRes.json().catch(() => ({}));
      // Throw rather than alert(): CameraCaptureModal keeps the shot on screen
      // with the error, so the staffer retries with the tick instead of
      // walking back to reshoot it.
      if (!uploadRes.ok) throw new Error(uploadData.error || "Upload failed.");

      // Save photo URL to checklist item
      const attachRes = await fetch(`/api/checklists/${id}/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoUrl: uploadData.url }),
      });
      mutate();
      // Uploaded to storage but not recorded on the step: the thumbnail never
      // appears and the step stays un-tickable, so this must not pass quietly.
      if (!attachRes.ok && !sessionExpiryHandled()) {
        throw new Error("Photo saved but not attached to the step.");
      }
    } finally {
      setUploadingItem(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!checklist) {
    return (
      <div className="p-6 text-center">
        <p className="text-muted-foreground">Checklist not found</p>
        <Link href="/checklists" className="mt-2 text-sm text-brand-text hover:underline">Back</Link>
      </div>
    );
  }

  const completedCount = checklist.items.filter((i) => i.isCompleted).length;
  const totalCount = checklist.items.length;
  const progress = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <div className="p-6 lg:p-8">
      {/* Fullscreen camera modal — getUserMedia-based, 100% camera-only.
          Replaces the legacy <input type="file" capture> path which
          some Android browsers fell through to a gallery chooser. */}
      <CameraCaptureModal
        open={cameraOpenForItem !== null}
        facingMode="environment"
        title="Photo proof"
        onCapture={handleCameraCapture}
        onClose={() => setCameraOpenForItem(null)}
      />

      {/* Photo preview modal */}
      {photoPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onClick={() => setPhotoPreview(null)}>
          <button className="absolute top-4 right-4 text-white" onClick={() => setPhotoPreview(null)}>
            <X className="h-6 w-6" />
          </button>
          <img src={photoPreview} alt="Photo proof" className="max-h-[80vh] max-w-[90vw] rounded-lg" />
        </div>
      )}

      {/* Header */}
      <div className="mb-6">
        <button type="button" onClick={goBack} className="inline-flex min-h-[44px] items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-1">
          <ArrowLeft className="h-4 w-4" />Back
        </button>
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold text-foreground">{checklist.sop.title}</h1>
          <Badge className={STATUS_COLORS[checklist.status]}>{checklist.status.replace("_", " ")}</Badge>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {checklist.outlet.name} · {SHIFT_LABELS[checklist.shift]} shift · {checklist.sop.category.name}
          {checklist.assignedTo && ` · Assigned to ${checklist.assignedTo.name}`}
        </p>
      </div>

      {/* Progress */}
      <Card className="mb-6">
        <CardContent className="p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium">Progress</span>
            <span className="text-sm font-bold">{completedCount}/{totalCount} items · {progress}%</span>
          </div>
          <div className="rounded-full bg-muted h-3 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                checklist.status === "COMPLETED" ? "bg-ok" : "bg-ink"
              }`}
              style={{ width: `${progress}%` }}
            />
          </div>
          {checklist.status === "COMPLETED" && checklist.completedBy && (
            <p className="mt-2 text-xs text-ok-text flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Completed by {checklist.completedBy.name}
              {checklist.completedAt && ` at ${formatTime(checklist.completedAt)}`}
            </p>
          )}
        </CardContent>
      </Card>

      {/* SOP Content */}
      {checklist.sop.content && (
        <Card className="mb-6">
          <CardContent className="p-4">
            <h3 className="text-sm font-medium mb-2">Guidelines</h3>
            <p className="text-xs text-muted-foreground whitespace-pre-wrap">{checklist.sop.content}</p>
          </CardContent>
        </Card>
      )}

      {/* Checklist Items */}
      <div className="space-y-2">
        {checklist.items.map((item) => (
          <Card key={item.id} className={`transition-all ${item.isCompleted ? "opacity-75" : ""}`}>
            <CardContent className="p-0">
              <div className="flex items-start gap-3 p-4">
                {/* Checkbox — instant toggle */}
                <button
                  onClick={() => toggleItem(item)}
                  className="mt-0.5 shrink-0 active:scale-90 transition-transform"
                >
                  {item.isCompleted ? (
                    <CheckCircle2 className="h-5 w-5 text-ok" />
                  ) : (
                    <Circle className="h-5 w-5 text-muted-foreground/40 hover:text-brand-text transition-colors" />
                  )}
                </button>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-brand-text/60">#{item.stepNumber}</span>
                    <h4 className={`text-sm font-medium ${item.isCompleted ? "line-through text-muted-foreground" : "text-foreground"}`}>
                      {item.title}
                    </h4>
                    {item.photoRequired && !item.photoUrl && (
                      <span className="flex items-center gap-0.5 rounded-full bg-danger-soft px-1.5 py-0.5 text-[9px] font-medium text-danger-text">
                        <Camera className="h-2.5 w-2.5" />Required
                      </span>
                    )}
                    {item.photoRequired && item.photoUrl && (
                      <span className="flex items-center gap-0.5 rounded-full bg-ok-soft px-1.5 py-0.5 text-[9px] font-medium text-ok-text">
                        <Camera className="h-2.5 w-2.5" />Done
                      </span>
                    )}
                  </div>
                  {item.description && (
                    <p className="mt-0.5 text-xs text-muted-foreground">{item.description}</p>
                  )}
                  {item.isCompleted && item.completedBy && (
                    <p className="mt-1 text-[10px] text-muted-foreground/50 flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {item.completedBy.name}
                      {item.completedAt && ` · ${formatTime(item.completedAt)}`}
                    </p>
                  )}
                  {item.notes && (
                    <p className="mt-1 text-xs text-info-text bg-info-soft rounded px-2 py-1">
                      {item.notes}
                    </p>
                  )}
                  {/* Photo thumbnail with retake/delete controls */}
                  {item.photoUrl && (
                    <div className="mt-2 relative inline-block">
                      <button onClick={() => setPhotoPreview(item.photoUrl)} aria-label="View photo">
                        <img
                          src={item.photoUrl}
                          alt="Photo proof"
                          className="h-16 w-16 rounded-lg object-cover border border-border hover:opacity-80 transition-opacity"
                        />
                      </button>
                      <button
                        onClick={() => handleDeletePhoto(item.id)}
                        disabled={uploadingItem === item.id}
                        aria-label="Delete photo"
                        className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-danger text-on-ink shadow-md hover:bg-danger disabled:opacity-50"
                      >
                        <X className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => handlePhotoClick(item.id)}
                        disabled={uploadingItem === item.id}
                        aria-label="Retake photo"
                        title="Retake"
                        className="absolute -bottom-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-on-ink shadow-md hover:bg-ink disabled:opacity-50"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Action buttons */}
                <div className="flex gap-1 shrink-0">
                  <button
                    onClick={() => handlePhotoClick(item.id)}
                    disabled={uploadingItem === item.id}
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                    title="Take photo"
                  >
                    {uploadingItem === item.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : item.photoUrl ? (
                      <ImageIcon className="h-3.5 w-3.5 text-ok" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    onClick={() => {
                      setNotesOpen(notesOpen === item.id ? null : item.id);
                      setNoteText(item.notes ?? "");
                    }}
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                    title="Add note"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Notes input */}
              {notesOpen === item.id && (
                <div className="border-t border-border px-4 py-3 bg-muted/30">
                  <textarea
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Add a note..."
                    rows={2}
                    className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs resize-none"
                    autoFocus
                  />
                  <div className="mt-2 flex gap-2 justify-end">
                    <Button variant="outline" size="sm" onClick={() => setNotesOpen(null)}>Cancel</Button>
                    <Button size="sm" onClick={() => saveNote(item.id)} className="bg-ink hover:bg-ink-hover">
                      Save note
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
