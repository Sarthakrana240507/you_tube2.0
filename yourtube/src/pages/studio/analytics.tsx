import AnalyticsView from "@/components/studio/AnalyticsView";
import StudioPage from "@/components/studio/StudioPage";

export default function Page() {
  return <StudioPage title="Channel analytics">{() => <AnalyticsView />}</StudioPage>;
}
