type ShareTarget = {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  clipboard?: { writeText(text: string): Promise<void> };
};
export type ShareOutcome = "shared" | "copied" | "cancelled" | "manual";

/** Invoke the native share sheet in the original click gesture; never send automatically. */
export async function shareText(target: ShareTarget, text: string, preferShare = true): Promise<ShareOutcome> {
  if (preferShare && typeof target.share === "function") {
    try {
      if (!target.canShare || target.canShare({ text })) {
        await target.share({ text });
        return "shared";
      }
    } catch (error) {
      // Cancelling the share sheet must not unexpectedly overwrite the clipboard.
      if (error instanceof Error && error.name === "AbortError") return "cancelled";
    }
  }
  try {
    if (!target.clipboard?.writeText) return "manual";
    await target.clipboard.writeText(text);
    return "copied";
  } catch {
    return "manual";
  }
}
