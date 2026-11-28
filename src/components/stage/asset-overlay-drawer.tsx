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
    <div className="flex h-full w-full flex-col border-2 border-cobalt bg-white text-ink">
      {/* Cobalt Asset Stage Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-cobalt px-6 py-3.5 text-white">
        <div className="flex items-center gap-4">
          <span className="border border-white px-2 py-0.5 font-mono text-xs font-bold uppercase tracking-wider">
            ACTIVE ASSET
          </span>
          <span className="font-display text-base font-bold">{asset.title}</span>
          <span className="font-mono text-xs opacity-80">
            [{asset.key} · {asset.kind}]
          </span>
        </div>

        <div className="flex items-center gap-2">
          {asset.url && (
            <a
              href={asset.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-2 border border-white/60 px-3 font-mono text-[11px] uppercase tracking-wider text-white transition-colors hover:bg-white hover:text-cobalt"
            >
              <span>Open Tab</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <Button variant="ink" size="sm" onClick={onClose} className="border-white">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Slides [Esc]
          </Button>
        </div>
      </div>

      {/* Body: Popup Controller, Inline Spreadsheet, Video, or Live Iframe */}
      <div className="flex-1 overflow-auto p-6">
        {asset.openBehavior === "popup" ? (
          <div className="flex h-full min-h-[340px] flex-col items-start justify-between border border-ink bg-paper-subtle p-8 text-left">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 bg-ink px-3 py-1 font-mono text-xs uppercase text-white">
                <AppWindow className="h-3.5 w-3.5" />
                <span>
                  {popupWindowOpen
                    ? "CHILD BROWSER WINDOW ACTIVE"
                    : "CONTROLLED POPUP ASSET"}
                </span>
              </div>
              <h3 className="font-display text-3xl font-bold text-ink">
                {asset.title}
              </h3>
              <p className="max-w-xl font-sans text-base text-ink-muted">
                This asset opens in a dedicated browser window ({asset.url}) so sites
                that block iframe embedding (such as authenticated Google Sheets or SaaS
                dashboards) render natively. Saying &ldquo;back to presentation&rdquo;
                closes the child window automatically.
              </p>
            </div>

            <div className="flex flex-wrap gap-3 pt-6">
              {onRelaunchPopup && (
                <Button variant="default" onClick={onRelaunchPopup}>
                  <ExternalLink className="h-4 w-4" />
                  Launch / Focus Asset Window
                </Button>
              )}
              <Button variant="outline" onClick={onClose}>
                Close Asset & Return to Deck
              </Button>
            </div>
          </div>
        ) : asset.kind === "spreadsheet" &&
          asset.spreadsheetRows &&
          asset.spreadsheetRows.length > 0 ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between font-mono text-xs uppercase text-ink-muted">
              <span>INLINE SHEET DATA · CLICK ANY ROW TO HIGHLIGHT</span>
              <span>ALIASES: {asset.voiceAliases.join(", ")}</span>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  {headers.map((h, i) => (
                    <TableHead key={i}>{h}</TableHead>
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
                      <TableCell className="font-display font-semibold">
                        {row.col1}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{row.col2}</TableCell>
                      <TableCell className="font-mono text-xs">{row.col3}</TableCell>
                      <TableCell className="font-mono text-xs">{row.col4}</TableCell>
                      <TableCell className="font-mono text-xs font-bold">
                        {row.col5}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : asset.kind === "video" ? (
          <div className="flex h-full min-h-[380px] items-center justify-center border border-ink bg-[#0A0A0A] p-4">
            <video
              src={asset.videoUrl || asset.url}
              controls
              autoPlay
              className="max-h-[540px] w-full"
            />
          </div>
        ) : (
          <div className="flex h-full min-h-[420px] flex-col border border-ink">
            <div className="flex items-center justify-between border-b border-ink bg-paper-subtle px-4 py-2 font-mono text-xs">
              <span className="truncate">{asset.url}</span>
              <button
                type="button"
                onClick={() => setIframeKey((k) => k + 1)}
                className="inline-flex items-center gap-1.5 text-ink hover:text-cobalt"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reload Frame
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
