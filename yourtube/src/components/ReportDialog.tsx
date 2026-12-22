import { useState } from "react";
import { toast } from "sonner";
import api from "@/lib/axiosinstance";
import { useSubmit } from "@/lib/useSubmit";
import { videoTitle } from "@/lib/video";
import type { Video } from "@/types";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { Textarea } from "./ui/textarea";

// Values must match REPORT_REASONS in server/models/Report.js.
export const REASONS = [
  ["spam", "Spam"],
  ["harassment", "Harassment or bullying"],
  ["hate", "Hateful content"],
  ["violence", "Violent or dangerous content"],
  ["sexual", "Sexual content"],
  ["copyright", "Copyright problem"],
  ["misleading", "Misleading"],
  ["other", "Something else"],
] as const;

export default function ReportDialog({ video, onClose }: { video: Video; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const { submit, busy, error } = useSubmit(async () => {
    await api.post(`/reports/videos/${video._id}`, { reason, details: details.trim() });
    toast.success("Report sent. Thank you.");
    onClose();
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Report video</DialogTitle>
          <DialogDescription className="line-clamp-2">{videoTitle(video)}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-1">
            <legend className="sr-only">Reason</legend>
            {REASONS.map(([value, label]) => (
              <label key={value} className="flex cursor-pointer items-center gap-3 rounded-md p-1.5 text-sm hover:bg-secondary">
                <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} />
                {label}
              </label>
            ))}
          </fieldset>
          <Textarea aria-label="Details" placeholder="Details (optional)" value={details} maxLength={1000} rows={3} onChange={(e) => setDetails(e.target.value)} />
          {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !reason}>{busy ? "Sending..." : "Send report"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
