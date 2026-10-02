import { RacePageClient } from "./RacePageClient";

type PageProps = {
  params: Promise<{ raceId: string }>;
};

export default async function RacePage({ params }: PageProps) {
  const { raceId } = await params;
  return <RacePageClient raceId={raceId} />;
}
