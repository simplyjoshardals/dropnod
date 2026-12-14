import type { Metadata } from "next";
import { CustomerScreen } from "./CustomerScreen";

export const metadata: Metadata = {
  title: "Your delivery | DropNod",
  robots: { index: false, follow: false },
};

export default function CustomerPage() {
  return <CustomerScreen />;
}
