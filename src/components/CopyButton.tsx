"use client";

import { useState } from "react";

export function CopyButton({
  label,
  copiedLabel = "복사되었습니다 ✓",
  textToCopy,
  variant = "secondary",
}: {
  label: string;
  copiedLabel?: string;
  textToCopy: string;
  variant?: "primary" | "dark" | "secondary" | "subtle";
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = textToCopy;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  }

  const cls =
    variant === "primary"
      ? "btn-primary"
      : variant === "dark"
        ? "btn-primary btn-dark"
        : variant === "subtle"
          ? "btn-subtle"
          : "btn-secondary";

  return (
    <button type="button" className={cls} onClick={handleCopy}>
      {copied ? copiedLabel : label}
    </button>
  );
}
