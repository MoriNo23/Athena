"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ReactElement, ReactNode } from "react";

/** Header tooltip: label + shortcut, quick to appear, app-styled.
    (The ZoomControls component that also lived here moved into the reader
    ⋯ menu submenu in critique pass 3 — only Tip remains.) */
export function Tip({ label, children }: { label: ReactNode; children: ReactElement }) {
  return (
    <Tooltip delayDuration={280}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="bottom" className="text-xs">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
