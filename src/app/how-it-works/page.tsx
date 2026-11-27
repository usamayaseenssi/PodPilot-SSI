import { redirect } from "next/navigation";

// The architecture, checks and accuracy results now live on the Proof page.
export default function HowItWorks() {
  redirect("/proof");
}
