import type { Metadata } from "next";
import { CUSTOMER_PREVIEW } from "@/lib/previews";
import { CustomerScreen } from "./CustomerScreen";

export const metadata: Metadata = {
  title: "Your delivery | DropNod",
  ...CUSTOMER_PREVIEW,
  robots: { index: false, follow: false },
};

export default function CustomerPage() {
  return <CustomerScreen />;
}
