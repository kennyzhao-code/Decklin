"use client";

import React, { useRef, useState } from "react";
import { Upload } from "lucide-react";

interface FileDropZoneProps {
  accept: string;
  multiple?: boolean;
  label: string;
  hint: string;
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}

/** Drag-and-drop area that also opens the system file browser on click or Enter/Space. */
export function FileDropZone({
  accept,
  multiple = true,
  label,
  hint,
  onFiles,
  disabled,
}: FileDropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const emit = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    onFiles(multiple ? Array.from(list) : [list[0]]);
  };

  const browse = () => {
    if (!disabled) inputRef.current?.click();
  };

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      onClick={browse}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          browse();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!disabled) emit(e.dataTransfer.files);
      }}
      className={`cursor-pointer rounded-md border border-dashed p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt ${
        disabled ? "cursor-not-allowed opacity-40" : ""
      } ${
        dragging
          ? "border-cobalt bg-cobalt-soft text-cobalt"
          : "border-rule bg-paper-subtle hover:border-cobalt hover:bg-white"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple={multiple}
        accept={accept}
        className="hidden"
        onChange={(e) => {
          emit(e.target.files);
          e.target.value = ""; // allow choosing the same file again
        }}
      />
      <div className="flex items-center justify-between gap-3">
        <span className="font-sans text-sm font-medium text-ink">{label}</span>
        <Upload className="h-4 w-4 shrink-0 text-cobalt" />
      </div>
      <p className={`mt-1 font-sans text-xs ${dragging ? "text-cobalt" : "text-ink-muted"}`}>
        {hint}
      </p>
    </div>
  );
}
