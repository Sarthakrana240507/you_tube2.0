import LikedContent from "@/components/LikedContent";
import RequireAuth from "@/components/RequireAuth";

export default function Page() {
  return (
    <div className="max-w-4xl p-4 md:p-6">
      <h1 className="mb-6 text-2xl font-bold">Liked videos</h1>
      <RequireAuth>{() => <LikedContent />}</RequireAuth>
    </div>
  );
}
