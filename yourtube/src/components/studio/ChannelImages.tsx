import { useRef, type ChangeEvent } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import api, { errorMessage } from "@/lib/axiosinstance";
import { assetUrl } from "@/lib/config";
import type { User } from "@/types";

/** The profile picture and the banner of a channel. */
export default function ChannelImages({ user }: { user: User }) {
  const { setUser } = useAuth();
  const avatarPicker = useRef<HTMLInputElement>(null);
  const bannerPicker = useRef<HTMLInputElement>(null);

  const upload = (path: string, limitMb: number, done: string) => async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > limitMb * 1024 * 1024) return toast.error(`The picture must be smaller than ${limitMb} MB.`);
    const body = new FormData();
    body.append("image", file);
    try {
      const { data } = await api.post<User>(path, body);
      setUser(data);
      toast.success(done);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const removeBanner = async () => {
    try {
      setUser((await api.delete<User>("/users/me/banner")).data);
      toast.success("Banner removed");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const banner = assetUrl(user.banner);
  return (
    <section aria-labelledby="images-heading" className="space-y-4 rounded-xl border p-4">
      <h2 id="images-heading" className="font-semibold">Pictures</h2>

      <div className="flex items-center gap-4">
        <Avatar className="h-20 w-20">
          <AvatarImage src={assetUrl(user.image)} alt="Your profile picture" />
          <AvatarFallback className="text-2xl">{(user.channelname || user.name || "U")[0]}</AvatarFallback>
        </Avatar>
        <div className="space-y-1">
          <input ref={avatarPicker} type="file" aria-label="Profile picture file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={upload("/users/me/avatar", 2, "Profile picture updated")} />
          <Button variant="outline" onClick={() => avatarPicker.current?.click()}>Change picture</Button>
          <p className="text-xs text-muted-foreground">JPEG, PNG or WebP, up to 2 MB. Shown as a circle.</p>
        </div>
      </div>

      <div className="space-y-2">
        <div className="h-24 overflow-hidden rounded-lg bg-gradient-to-r from-blue-500 to-purple-600 sm:h-32">
          {banner && <img src={banner} alt="Your banner" className="h-full w-full object-cover" />}
        </div>
        <input ref={bannerPicker} type="file" aria-label="Banner file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={upload("/users/me/banner", 5, "Banner updated")} />
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => bannerPicker.current?.click()}>{banner ? "Change banner" : "Add banner"}</Button>
          {banner && <Button variant="ghost" onClick={removeBanner}>Remove banner</Button>}
          <p className="text-xs text-muted-foreground">JPEG, PNG or WebP, up to 5 MB. Wide pictures (about 2560 × 424) work best.</p>
        </div>
      </div>
    </section>
  );
}
