import type { Metadata } from "next";
import { RiderScreen } from "./RiderScreen";

export const metadata: Metadata = {
  title: "Your delivery run | DropNod",
  robots: { index: false, follow: false },
};

export default function RiderPage() {
  return <RiderScreen />;
}
