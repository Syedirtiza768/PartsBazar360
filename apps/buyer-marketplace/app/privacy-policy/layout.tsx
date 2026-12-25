import type { ReactNode } from "react";
import { EnglishOnly } from "@/components/EnglishOnly";

export default function Layout({ children }: { children: ReactNode }) {
  return <EnglishOnly>{children}</EnglishOnly>;
}
