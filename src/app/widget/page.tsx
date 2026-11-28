import Chat from "@/components/chat/Chat";
import { defaultLanguage, storeInfo } from "@/lib/catalog";
import { isDemoMode } from "@/lib/demo";

/** Chat without the store panel, loaded in an iframe by public/embed.js. */
export default function Widget() {
  return (
    <main className="h-dvh">
      <Chat store={storeInfo()} defaultLanguage={defaultLanguage} demo={isDemoMode()} variant="widget" />
    </main>
  );
}
