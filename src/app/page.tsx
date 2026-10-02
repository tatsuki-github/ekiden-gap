import { CreateRaceForm } from "@/components/race/CreateRaceForm";
import { RaceBrowser } from "@/components/race/RaceBrowser";

export default function HomePage() {
  return (
    <main className="flex-1 pb-10">
      <div className="mx-auto w-full max-w-md px-4 pt-8 pb-4">
        <h1 className="text-2xl font-bold tracking-tight">駅伝タイム差</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          大会を選んで計測者として参加、または新規作成
        </p>
      </div>
      <RaceBrowser />
      <div className="mx-auto w-full max-w-md border-t border-zinc-200 dark:border-zinc-700" />
      <CreateRaceForm />
    </main>
  );
}
