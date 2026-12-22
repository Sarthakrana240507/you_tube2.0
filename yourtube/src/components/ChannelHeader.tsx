import type { ReactNode } from "react";
import { assetUrl } from "@/lib/config";
import { SOCIAL_SITES, type Channel } from "@/types";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import VerifiedBadge from "./VerifiedBadge";

export default function ChannelHeader({ channel, action }: { channel: Channel; action?: ReactNode }) {
  const name = channel.channelname || channel.name || "Channel";
  return (
    <div>
      <div className="h-24 overflow-hidden bg-gradient-to-r from-blue-500 to-purple-600 sm:h-40 lg:h-52">
        {channel.banner && <img src={assetUrl(channel.banner)} alt="" className="h-full w-full object-cover" />}
      </div>
      <div className="flex flex-col items-start gap-4 px-4 py-5 md:flex-row md:gap-6">
        <Avatar className="h-20 w-20 md:h-28 md:w-28">
          <AvatarImage src={assetUrl(channel.image)} alt="" />
          <AvatarFallback className="text-2xl">{name[0]}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1 space-y-2">
          <h1 className="break-words text-2xl font-bold md:text-3xl">
            {name} {channel.verified && <VerifiedBadge className="h-5 w-5" />}
          </h1>
          <p className="text-sm text-muted-foreground">
            {channel.username && `@${channel.username} • `}
            {channel.subscriberCount ?? 0} {channel.subscriberCount === 1 ? "subscriber" : "subscribers"}
            {channel.videoCount !== undefined && ` • ${channel.videoCount} ${channel.videoCount === 1 ? "video" : "videos"}`}
          </p>
          {channel.description && (
            <p className="line-clamp-2 max-w-2xl text-sm text-muted-foreground">{channel.description}</p>
          )}
          <div className="flex flex-wrap gap-3 text-sm">
            {SOCIAL_SITES.filter((site) => channel.socialLinks?.[site]).map((site) => (
              <a key={site} href={channel.socialLinks?.[site]} target="_blank" rel="noopener noreferrer nofollow" className="capitalize text-blue-500 hover:underline">
                {site}
              </a>
            ))}
          </div>
        </div>
        {action}
      </div>
    </div>
  );
}
