import type { Metadata } from "next";
import { RIDER_PREVIEW } from "@/lib/previews";
import { RiderScreen } from "./RiderScreen";

export const metadata: Metadata = {
  title: "Your delivery run | DropNod",
  ...RIDER_PREVIEW,
  robots: { index: false, follow: false },
};

export default function RiderPage() {
  return <RiderScreen />;
}
