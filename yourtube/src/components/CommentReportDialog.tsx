import { useState } from "react";
import { toast } from "sonner";
import api from "@/lib/axiosinstance";
import { useSubmit } from "@/lib/useSubmit";
import type { Comment } from "@/types";
import { REASONS } from "./ReportDialog";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { Textarea } from "./ui/textarea";

export default function CommentReportDialog({ comment, onClose }: { comment: Comment; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const { submit, busy, error } = useSubmit(async () => {
    await api.post(`/comments/${comment._id}/report`, { reason, details: details.trim() || undefined });
    toast.success("Report sent. Thank you.");
    onClose();
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Report comment</DialogTitle>
          <DialogDescription className="line-clamp-2">{comment.text}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-1">
            <legend className="sr-only">Reason</legend>
            {REASONS.map(([value, label]) => (
              <label key={value} className="flex cursor-pointer items-center gap-3 rounded-md p-1.5 text-sm hover:bg-secondary">
                <input type="radio" name="comment-reason" value={value} checked={reason === value} onChange={() => setReason(value)} />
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
