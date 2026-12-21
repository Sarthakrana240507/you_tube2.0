import Videogrid from "@/components/Videogrid";

export default function Home() {
  return (
    <div className="p-4 md:p-6">
      <h1 className="sr-only">Home</h1>
      <Videogrid emptyText="Create a channel and upload the first video." />
    </div>
  );
}
