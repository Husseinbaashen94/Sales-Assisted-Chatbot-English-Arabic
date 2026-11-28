import Chat from "@/components/chat/Chat";
import { defaultLanguage, storeInfo } from "@/lib/catalog";

export default function Home() {
  return (
    <main className="h-dvh">
      <Chat store={storeInfo()} defaultLanguage={defaultLanguage} variant="page" />
    </main>
  );
}
