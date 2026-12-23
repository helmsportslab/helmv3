"use client";

import { useEffect, useState } from "react";
import { haptic } from "../../lib/haptics";
import { chReport } from "../../lib/track";
import { openPendingTab } from "../../lib/in-app-browser";
import { useToast } from "../../ui/Toast";
import { dayLabel, type ChConv, type ChFile } from "./model";
import type { ChMessagesApi } from "./MessagesView";


/** "2.4 MB": a file size for a row. Lives here so files.ts never imports a value from MessagesView (check:cycles). */
export function fileSize(b: number) {
  if (!b) return "";
  const k = 1024;
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(3, Math.floor(Math.log(b) / Math.log(k)));
  return `${(b / k ** i).toFixed(i ? 1 : 0).replace(/\.0$/, "")} ${units[i]}`;
}
/**
 * A conversation's shared files (D-48), read once per open conversation and
 * again on Try again. Phone and desktop Details draw their own rows from it:
 * loading (CH-7409), didn't load (CH-7214), none yet (CH-7306). `open` signs
 * the file through its message's attachments and opens it; a failure says so
 * (CH-7021).
 */
export function useConversationFiles(api: ChMessagesApi, conv: ChConv) {
  const toast = useToast();
  const [files, setFiles] = useState<ChFile[] | null>(null);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const load = api.files;
  useEffect(() => {
    let live = true;
    setFailed(false);
    setFiles(null);
    load(conv.id)
      .then((r) => {
        if (!live) return;
        if (!r) return setFailed(true);
        setFiles(r.files);
        setTotal(r.total);
      })
      .catch((err: unknown) => {
        // A null answer is reported where it is read; a throw is reported here.
        chReport(err, { surface: "messages.files", extra: { conversationId: conv.id } });
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [load, conv.id, attempt]);
  const open = async (f: ChFile) => {
    // On the web the tab opens inside the tap, or iPhone Safari blocks it as a pop-up; the signed address fills it in.
    // In the iOS app the file opens in the in-app browser instead of Safari.app (openPendingTab).
    const tab = openPendingTab("about:blank");
    const list = await api.attachments(f.messageId).catch((err: unknown) => {
      chReport(err, { surface: "messages.attachments", action: "openFile", severity: "low", extra: { messageId: f.messageId } });
      return null;
    });
    const hit = list?.find((x) => x.id === f.id) ?? null;
    if (!hit?.url) {
      tab.cancel();
      haptic("error");
      toast({ tone: "error", title: `Couldn’t open ${f.name}`, body: "Try again.", code: "CH-7021" });
      return;
    }
    tab.land(hit.url);
  };
  /** The next page, added under what is already listed (CH-7214 if it doesn't load; the list stays). */
  const more = async () => {
    if (!files || loadingMore) return;
    setLoadingMore(true);
    const r = await load(conv.id, files.length).catch((err: unknown) => {
      chReport(err, { surface: "messages.files", action: "more", severity: "low", extra: { conversationId: conv.id } });
      return null;
    });
    setLoadingMore(false);
    if (!r) {
      haptic("error");
      toast({ tone: "error", title: "Couldn’t load more files", body: "Try again.", code: "CH-7214" });
      return;
    }
    // A file sent meanwhile pushes one down onto the next page: it is listed once.
    const have = new Set(files.map((f) => f.id));
    setFiles([...files, ...r.files.filter((f) => !have.has(f.id))]);
    // A page with nothing new ends the list, whatever was counted.
    setTotal(r.files.some((f) => !have.has(f.id)) ? r.total : files.length);
  };
  return { files, total, failed, retry: () => setAttempt((n) => n + 1), open, more, loadingMore };
}

export const fileKind = (mime: string) =>
  mime === "application/pdf" ? "PDF" : mime.startsWith("image/") ? "Image" : mime.startsWith("video/") ? "Video" : mime.startsWith("audio/") ? "Audio" : "File";

/** "PDF · 48 KB · Today", the second line of a file row. */
export const fileMeta = (f: ChFile, api: ChMessagesApi) =>
  [fileKind(f.mime), fileSize(f.size), f.sentAt ? dayLabel(f.sentAt, api.now, api.timeZone) : null].filter(Boolean).join(" · ");

/** The label on a file bubble's tile (MSG-221): the extension when there is one ("PDF", "MOV"), else the kind in capitals. */
export function fileTypeLabel(name: string, mime: string): string {
  const ext = /\.([a-z0-9]{1,4})$/i.exec(name)?.[1];
  if (ext) return ext.toUpperCase();
  return mime === "application/pdf" ? "PDF" : mime.startsWith("video/") ? "MOV" : mime.startsWith("audio/") ? "AUDIO" : "FILE";
}

/** "0:42", "12:05": a clip's length for the file bubble's second line ("Video · 0:42"). */
export function durationLabel(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The file bubble's second line: "Video · 0:42" when the length is known, else "PDF · 96 KB" (MSG-221). */
export function fileSubline(f: { mime: string; size: number; durationSeconds?: number | null }): string {
  if (f.durationSeconds && (f.mime.startsWith("video/") || f.mime.startsWith("audio/"))) return `${fileKind(f.mime)} · ${durationLabel(f.durationSeconds)}`;
  return [fileKind(f.mime), fileSize(f.size)].filter(Boolean).join(" · ");
}
