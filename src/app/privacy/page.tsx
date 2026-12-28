import type { Metadata } from "next";
import { PrivacyView } from "@/components/booking/PrivacyView";

export const metadata: Metadata = {
  title: "Siam Barber · Απόρρητο",
};

export default function PrivacyPage() {
  return <PrivacyView />;
}
