import type { Metadata } from "next";
import { VendorScreen } from "./VendorScreen";

export const metadata: Metadata = {
  title: "Your delivery | DropNod",
  robots: { index: false, follow: false },
};

export default function VendorPage() {
  return <VendorScreen />;
}
