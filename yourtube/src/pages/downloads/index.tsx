import RequireAuth from "@/components/RequireAuth";
import Videogrid from "@/components/Videogrid";

export default function DownloadsPage() {
  return (
    <div className="p-4 md:p-6">
      <h1 className="mb-1 text-2xl font-bold">My downloads</h1>
      <p className="mb-6 text-sm text-muted-foreground">Videos you have downloaded.</p>
      <RequireAuth>
        {() => <Videogrid url="/downloads" emptyText="Videos you download will appear here." />}
      </RequireAuth>
    </div>
  );
}
