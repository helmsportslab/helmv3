"use client";

/**
 * Team Hub "Next up", Documents (docs/clubhouse/team-hub SPEC 6): the coach's drop zone, then each folder's files. Upload,
 * open and delete are TeamHub's own (upload.ts, upload-rules.ts unchanged).
 */
import {
  Download,
  Ellipsis,
  FileSpreadsheet,
  FileText,
  FileType,
  Folder,
  Image as ImageIcon,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import type { ChHubFile } from "../../../data/hub";
import { EmptyState } from "../../../ui/States";
import { Icon } from "../../../ui/Icon";
import { Menu } from "../../../ui/Menu";
import { plural } from "../../../lib/plural";
import { HUB_UPLOAD_ACCEPT } from "../upload-rules";
import { HubCard, HubFailed, HubStep } from "./cards";
import type { HubNextProps } from "./types";

const FILE_ICON: Record<string, typeof FileText> = {
  PDF: FileText,
  DOC: FileType,
  XLS: FileSpreadsheet,
  IMG: ImageIcon,
};
const FOLDER_ORDER = ["Travel", "Team", "Policies"];

/** Coach: who sees it and when; player: the date (SPEC 6). */
function fileLine(
  f: ChHubFile,
  coach: boolean,
): { text: string; draft: boolean } {
  if (!coach)
    return { text: [f.size, f.date].filter(Boolean).join(" · "), draft: false };
  if (f.planId && !f.isPublic)
    return {
      text: ["Draft · Only coaches", f.date].filter(Boolean).join(" · "),
      draft: true,
    };
  return {
    text: ["Shared with players", f.date, f.size].filter(Boolean).join(" · "),
    draft: false,
  };
}

function DropZone({ p }: { p: HubNextProps }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const { docsPicker, uploading } = p;
  useEffect(() => {
    docsPicker.current = () => {
      if (!uploading) input.current?.click();
    };
    return () => {
      docsPicker.current = null;
    };
  }, [docsPicker, uploading]);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const files = [...e.dataTransfer.files];
    if (files.length) p.onUpload(files);
  };
  return (
    <>
      <button
        data-ctl="CTL-P010-076"

        type="button"
        className="ch-hn-drop"
        data-over={over || undefined}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        disabled={uploading}
        data-ch-code={uploading ? "CH-10401" : undefined}
      >
        <Icon icon={Upload} size={20} />
        <b>
          {uploading
            ? "Uploading…"
            : p.phone
              ? "Tap to add files"
              : "Drop files to share with the team"}
        </b>
        {uploading ? (
          <span className="ch-hn-prog" aria-hidden="true">
            <i />
          </span>
        ) : (
          <em>PDF, Office files, images, video or zip, up to 25 MB</em>
        )}
      </button>
      <input
        ref={input}
        type="file"
        multiple
        accept={HUB_UPLOAD_ACCEPT}
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) p.onUpload(files);
        }}
      />
    </>
  );
}

export function HubDocs({ p }: { p: HubNextProps }) {
  const coach = p.data.role === "coach";
  const folders = [...p.docs.folders].sort((a, b) => {
    const ia = FOLDER_ORDER.indexOf(a.name);
    const ib = FOLDER_ORDER.indexOf(b.name);
    return (
      (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.name.localeCompare(b.name)
    );
  });
  return (
    <div className="ch-hn-stack">
      {coach && !p.data.documents.error ? (
        <HubStep order={0}>
          <DropZone p={p} />
        </HubStep>
      ) : null}
      {p.data.documents.error ? (
        <HubFailed
          title="Documents"
          id="ch-hn-docs"
          code="CH-10204"
          what="documents"
          covered={p.covered}
        />
      ) : !folders.length ? (
        <EmptyState
          size="page"
          icon={Folder}
          code="CH-10304"
          shape="rows"
          shapeCount={3}
          title="No documents yet"
          body={
            coach
              ? "Files you share show here in folders."
              : "Files your coaches share show here."
          }
        />
      ) : (
        <div className={p.phone ? "ch-hn-stack" : "ch-hn-two"}>
          {folders.map((f, i) => (
            <HubStep key={f.name} order={i + 1}>
              <HubCard
                title={f.name}
                id={`ch-hn-folder-${i}`}
                aside={
                  <span className="ch-hn-aside ch-num">
                    {plural(f.files.length, "file")}
                  </span>
                }
              >
                <ul className="ch-hn-rows">
                  {f.files.map((d) => {
                    const line = fileLine(d, coach);
                    return (
                      <li key={d.id} className="ch-hn-file">
                        <button
                          data-ctl="CTL-P010-077"
                          type="button"
                          className="ch-hn-row"
                          onClick={() => p.onOpen(d)}
                          disabled={p.opening === d.id}
                          aria-label={`Open ${d.title}, ${line.text}, ${d.type}`}
                        >
                          <span className="ch-hn-sq is-soft" aria-hidden="true">
                            <Icon
                              icon={FILE_ICON[d.type] ?? FileText}
                              size={16}
                            />
                          </span>
                          <span className="ch-hn-row__b">
                            <b>{d.title}</b>
                            <span
                              className={
                                "ch-num" + (line.draft ? " is-brass" : "")
                              }
                            >
                              {line.text}
                            </span>
                          </span>
                          <Icon
                            icon={Download}
                            size={15}
                            className="ch-hn-cv"
                          />
                        </button>
                        {coach && p.onDeleteFile ? (
                          <Menu
                            label={`More for ${d.title}`}
                            align="end"
                            items={[
                              {
                                label: d.planId ? "Delete plan" : "Delete file",
                                icon: Trash2,
                                danger: true,
                                onSelect: () => p.onDeleteFile!(d),
                              },
                            ]}
                            trigger={(t) => (
                              <button
                                data-ctl="CTL-P010-078"
                                type="button"
                                className="ch-hn-ibtn"
                                aria-label={`More for ${d.title}`}
                                {...t}
                              >
                                <Icon icon={Ellipsis} size={18} />
                              </button>
                            )}
                          />
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </HubCard>
            </HubStep>
          ))}
        </div>
      )}
    </div>
  );
}
