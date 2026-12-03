"use client";

import { useEffect } from "react";
import { SEG_COOKIE, writeSegCookie, type DeviceSegment } from "@/lib/segment-device";

/** Lembra neste aparelho se o salão é barbearia: o próximo login e a instalação já vêm com o Topete. */
export function SegmentSync({ value }: { value: DeviceSegment }) {
  useEffect(() => {
    if (!document.cookie.split("; ").includes(`${SEG_COOKIE}=${value}`)) writeSegCookie(value);
  }, [value]);
  return null;
}
