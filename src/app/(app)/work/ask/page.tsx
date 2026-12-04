import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import CivicAsk from "@/components/ai/CivicAsk";

export const metadata: Metadata = {
  title: "Ask · My Work · CityTrace",
};

export default function WorkAskPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Ask CityTrace"
        title="Ask a question about any project or report"
        description="Type it the way you would say it, in English or বাংলা. Every answer comes from the records and shows where it came from."
      />
      <CivicAsk />
    </div>
  );
}
