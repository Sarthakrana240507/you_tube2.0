import Link from "next/link";
import ChannelImages from "@/components/studio/ChannelImages";
import ChannelInfoForm from "@/components/studio/ChannelInfoForm";
import StudioPage from "@/components/studio/StudioPage";
import { Button } from "@/components/ui/button";

export default function Page() {
  return (
    <StudioPage title="Channel customization">
      {(user) => (
        <div className="max-w-2xl space-y-6">
          <Button variant="outline" asChild><Link href={`/channel/${user._id}`}>View your channel</Link></Button>
          <ChannelImages user={user} />
          <ChannelInfoForm user={user} />
        </div>
      )}
    </StudioPage>
  );
}
