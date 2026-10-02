import { EditRaceForm } from "@/components/race/EditRaceForm";

type PageProps = {
  params: Promise<{ raceId: string }>;
};

export default async function EditRacePage({ params }: PageProps) {
  const { raceId } = await params;
  return (
    <main className="flex-1">
      <EditRaceForm raceId={raceId} />
    </main>
  );
}
