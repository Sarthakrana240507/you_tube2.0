export const SOCIAL_SITES = ["website", "github", "twitter", "instagram", "youtube"] as const;
export type SocialLinks = Partial<Record<(typeof SOCIAL_SITES)[number], string>>;

export interface User {
  _id: string;
  email: string;
  name?: string;
  username?: string;
  image?: string;
  role?: "user" | "admin";
  emailVerified?: boolean;
  subscriberCount?: number;
  verified?: boolean;
  socialLinks?: SocialLinks;
  channelname?: string;
  description?: string;
  joinedon?: string;
  isPremium?: boolean;
  plan?: "Free" | "Bronze" | "Silver" | "Gold";
  downloads?: string[];
  lastDownload?: string | null;
}

export type Channel = Pick<
  User,
  "_id" | "name" | "username" | "channelname" | "description" | "image" | "joinedon" | "subscriberCount" | "socialLinks" | "verified"
>;

export interface Video {
  _id: string;
  category?: string;
  /** Seconds */
  duration?: number;
  channel?: { _id: string; name?: string; image?: string; verified: boolean; subscribers?: number };
  title?: string;
  videotitle?: string;
  videochanel?: string;
  uploader?: string;
  description?: string;
  videoUrl?: string;
  filepath?: string;
  views?: number;
  Like?: number;
  Dislike?: number;
  createdAt?: string;
  publishedAt?: string;
  tags?: string[];
  visibility?: "public" | "unlisted" | "private";
  status?: "draft" | "scheduled" | "published";
  audience?: "everyone" | "kids" | "adult";
  language?: string;
  license?: "standard" | "cc-by";
  commentsEnabled?: boolean;
  /** Path or address of the picture, for videos uploaded since processing was added. */
  thumbnail?: string;
  /** Signed addresses, present once a stored video is ready. */
  playback?: { hls?: string; download?: string };
  // Only sent to the video's owner and administrators.
  publishAt?: string;
  processing?: { state: "uploading" | "queued" | "processing" | "ready" | "failed"; progress?: number; error?: string | null };
  qualities?: number[];
  customThumbnail?: boolean;
  /** Seconds all viewers have watched. Owner only. */
  watchSeconds?: number;
  captions?: Caption[];
  /** Seconds to continue from, for a signed-in viewer who stopped part way. */
  resume?: number;
}

export interface Caption {
  _id: string;
  language: string;
  label: string;
}

/** A video as its creator sees it. */
export interface StudioVideo extends Video {
  commentCount: number;
  playlistCount: number;
}

export interface LibraryEntry {
  _id: string;
  videoid: Video;
  createdAt: string;
  watchedAt?: string;
  /** Seconds, from the history. */
  position?: number;
  watchSeconds?: number;
}

export interface Comment {
  _id: string;
  text: string;
  city?: string;
  likes: number;
  dislikes: number;
  userId: { _id: string; name?: string; channelname?: string; image?: string } | null;
  createdAt: string;
  editedAt?: string;
  parentId?: string | null;
  depth?: number;
  replyCount: number;
  pinned?: boolean;
  /** Written by the owner of the video. */
  isCreator?: boolean;
  /** How the signed-in viewer voted. */
  myVote?: "like" | "dislike" | null;
}

export interface CommentPage {
  items: Comment[];
  page: number;
  hasMore: boolean;
  /** Every comment on the video, replies included. Only on the top-level list. */
  total?: number;
  before?: string;
}

export type NotificationType = "subscriber" | "comment" | "reply" | "video" | "like";

export interface AppNotification {
  _id: string;
  type: NotificationType;
  read: boolean;
  createdAt: string;
  actor: { _id: string; name?: string; image?: string } | null;
  video: { _id: string; title?: string } | null;
  comment: { _id: string; text?: string } | null;
}

export interface NotificationPrefs {
  subscribers: boolean;
  comments: boolean;
  replies: boolean;
  videos: boolean;
  likes: boolean;
}

export interface SubscribedChannel {
  _id: string;
  name: string;
  image?: string;
  verified: boolean;
  subscribers: number;
  since: string;
}

/** One page of a feed. */
export interface Page<T> {
  items: T[];
  page: number;
  hasMore: boolean;
  total: number;
  /** Sent back for later pages so that new uploads do not shift them. */
  before: string;
}

export interface Playlist {
  _id: string;
  title: string;
  count: number;
  /** Whether it holds the video that was asked about. */
  contains: boolean;
}
