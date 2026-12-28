import type { Metadata } from "next";
import { InsightsApp } from "@/components/admin/InsightsApp";

export const metadata: Metadata = {
  title: "Siam Barber · Στατιστικά",
  robots: { index: false, follow: false },
};

export default function InsightsPage() {
  return <InsightsApp />;
}
