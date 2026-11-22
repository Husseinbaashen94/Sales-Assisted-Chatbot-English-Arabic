import Chat from "@/components/Chat";
import { business } from "@/lib/catalog";

/** Chat without page chrome, loaded in an iframe by public/embed.js. */
export default function Widget() {
  return (
    <main className="flex h-dvh flex-col">
      <Chat
        storeName={business.name}
        assistantName={business.assistantName}
        defaultLanguage={business.defaultLanguage as "ar" | "en"}
        variant="widget"
      />
    </main>
  );
}
