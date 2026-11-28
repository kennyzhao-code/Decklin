"use client";

import React, { useState } from "react";
import { PitchAsset } from "@/lib/pitch-data";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ArrowLeft, ExternalLink, RefreshCw, AppWindow } from "lucide-react";

interface AssetOverlayDrawerProps {
  asset: PitchAsset;
  popupWindowOpen?: boolean;
  onRelaunchPopup?: () => void;
  onClose: () => void;
}

export function AssetOverlayDrawer({
  asset,
  popupWindowOpen = false,
  onRelaunchPopup,
  onClose,
}: AssetOverlayDrawerProps) {
  const [selectedRowIdx, setSelectedRowIdx] = useState<number>(0);
  const [iframeKey, setIframeKey] = useState<number>(0);

  const headers = asset.spreadsheetHeaders ?? [
    "Column A",
    "Column B",
    "Column C",
    "Column D",
    "Column E",
  ];

  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-lg border-2 border-cobalt bg-white text-ink">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-cobalt px-5 py-3 text-white">
        <div className="flex items-center gap-3">
          <span className="rounded-sm bg-white/15 px-2 py-0.5 font-sans text-xs font-medium">
            {asset.kind}
          </span>
          <span className="font-display text-base font-semibold">
            {asset.title}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {asset.url && (
            <a
              href={asset.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/40 px-3 font-sans text-xs font-medium text-white transition-colors hover:bg-white hover:text-cobalt"
            >
              <span>Open in new tab</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <Button variant="ink" size="sm" onClick={onClose}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to slides
          </Button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-auto p-6">
        {asset.openBehavior === "popup" ? (
          <div className="flex h-full min-h-[340px] flex-col items-start justify-between rounded-md border border-rule bg-paper-subtle p-8 text-left">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-md bg-cobalt-soft px-3 py-1 font-sans text-xs font-medium text-cobalt">
                <AppWindow className="h-3.5 w-3.5" />
                <span>
                  {popupWindowOpen
                    ? "Browser window open"
                    : "Controlled popup window"}
                </span>
              </div>
              <h3 className="font-display text-2xl font-bold text-ink">
                {asset.title}
              </h3>
              <p className="max-w-xl font-sans text-sm text-ink-muted">
                This asset opens in a dedicated browser window ({asset.url}) so
                sites that block iframe embedding (like authenticated Google
                Sheets) render cleanly. Saying &ldquo;back to presentation&rdquo;
                closes it automatically.
              </p>
            </div>

            <div className="flex flex-wrap gap-3 pt-6">
              {onRelaunchPopup && (
                <Button variant="default" onClick={onRelaunchPopup}>
                  <ExternalLink className="h-4 w-4" />
                  Launch window
                </Button>
              )}
              <Button variant="outline" onClick={onClose}>
                Close & return to slides
              </Button>
            </div>
          </div>
        ) : asset.kind === "spreadsheet" &&
          asset.spreadsheetRows &&
          asset.spreadsheetRows.length > 0 ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between font-sans text-xs text-ink-muted">
              <span>Click any row to highlight it while speaking</span>
              <span>Voice triggers: {asset.voiceAliases.join(", ")}</span>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  {headers.map((h, i) => (
                    <TableHead key={i} className="text-sm">{h}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {asset.spreadsheetRows.map((row, idx) => {
                  const active = idx === selectedRowIdx;
                  return (
                    <TableRow
                      key={idx}
                      onClick={() => setSelectedRowIdx(idx)}
                      className={`cursor-pointer ${
                        active ? "bg-cobalt text-white hover:bg-cobalt" : ""
                      }`}
                    >
                      <TableCell className="font-sans text-lg font-semibold">
                        {row.col1}
                      </TableCell>
                      <TableCell className="font-mono text-lg">{row.col2}</TableCell>
                      <TableCell className="font-mono text-lg">{row.col3}</TableCell>
                      <TableCell className="font-mono text-lg">{row.col4}</TableCell>
                      <TableCell className="font-mono text-lg font-semibold">
                        {row.col5}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : asset.kind === "video" ? (
          <div className="flex h-full min-h-[380px] items-center justify-center rounded-md border border-rule bg-[#111318] p-4">
            <video
              src={asset.videoUrl || asset.url}
              controls
              autoPlay
              className="max-h-[540px] w-full rounded-sm"
            />
          </div>
        ) : (
          <div className="flex h-full min-h-[420px] flex-col overflow-hidden rounded-md border border-rule">
            <div className="flex items-center justify-between border-b border-rule bg-paper-subtle px-4 py-2 font-sans text-xs text-ink-muted">
              <span className="truncate">{asset.url}</span>
              <button
                type="button"
                onClick={() => setIframeKey((k) => k + 1)}
                className="inline-flex items-center gap-1.5 font-medium text-ink hover:text-cobalt"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reload
              </button>
            </div>
            <iframe
              key={iframeKey}
              src={asset.url}
              title={asset.title}
              className="h-full min-h-[380px] w-full flex-1 bg-white"
            />
          </div>
        )}
      </div>
    </div>
  );
}
