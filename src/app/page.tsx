import Chat from "@/components/Chat";
import { business } from "@/lib/catalog";

export default function Home() {
  return (
    <main className="flex h-dvh flex-col">
      <Chat
        storeName={business.name}
        assistantName={business.assistantName}
        defaultLanguage={business.defaultLanguage as "ar" | "en"}
        variant="page"
      />
    </main>
  );
}
