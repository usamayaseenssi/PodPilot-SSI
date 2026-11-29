import { redirect } from "next/navigation";

// Kept for old links: the system and workflow write-up lives on the Architecture page.
export default function HowItWorks() {
  redirect("/architecture");
}
