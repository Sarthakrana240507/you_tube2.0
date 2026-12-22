import type { AppNotification } from "@/types";

/** What a notification says and where it leads. */
export function describeNotification(n: AppNotification): { text: string; href: string } {
  const who = n.actor?.name || "Someone";
  const title = n.video?.title ? `“${n.video.title}”` : "your video";
  const watch = n.video ? `/watch/${n.video._id}` : "/";
  switch (n.type) {
    case "subscriber":
      return { text: `${who} subscribed to your channel`, href: n.actor ? `/channel/${n.actor._id}` : "/" };
    case "comment":
      return { text: `${who} commented on ${title}${n.comment?.text ? `: ${n.comment.text}` : ""}`, href: watch };
    case "reply":
      return { text: `${who} replied to your comment${n.comment?.text ? `: ${n.comment.text}` : ""}`, href: watch };
    case "video":
      return { text: `${who} uploaded ${title}`, href: watch };
    case "like":
      return { text: `${who} liked ${title}`, href: watch };
  }
}
