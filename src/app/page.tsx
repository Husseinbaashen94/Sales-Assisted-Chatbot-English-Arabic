import Chat from "@/components/chat/Chat";
import { defaultLanguage, storeInfo } from "@/lib/catalog";
import { isDemoMode } from "@/lib/demo";

export default function Home() {
  return (
    <main className="h-dvh">
      <Chat store={storeInfo()} defaultLanguage={defaultLanguage} demo={isDemoMode()} variant="page" />
    </main>
  );
}
