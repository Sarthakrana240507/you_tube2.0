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
  "_id" | "name" | "username" | "channelname" | "description" | "image" | "joinedon" | "subscriberCount" | "socialLinks"
>;

export interface Video {
  _id: string;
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
}

export interface LibraryEntry {
  _id: string;
  videoid: Video;
  createdAt: string;
  watchedAt?: string;
}

export interface Comment {
  _id: string;
  text: string;
  city?: string;
  likes: number;
  dislikes: number;
  userId: { _id: string; name?: string; channelname?: string; image?: string } | null;
  createdAt: string;
}
