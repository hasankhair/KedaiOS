import type { Metadata } from "next";
import { BrainPage } from "@/components/brain/brain-page";

export const metadata: Metadata = { title: "AI Business Brain" };

export default function Page() {
  return <BrainPage />;
}
