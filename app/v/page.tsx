import type { Metadata } from "next";
import { SELLER_PREVIEW } from "@/lib/previews";
import { VendorScreen } from "./VendorScreen";

export const metadata: Metadata = {
  title: "Your delivery | DropNod",
  ...SELLER_PREVIEW,
  robots: { index: false, follow: false },
};

export default function VendorPage() {
  return <VendorScreen />;
}
