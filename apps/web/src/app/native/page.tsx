import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NativePayment } from "@/components/native-payment";
import { NATIVE_MODE } from "@/lib/native-payment";

export default function NativePage() {
  if (!NATIVE_MODE) notFound();
  return <Suspense fallback={<main className="mx-auto max-w-rail p-8">Loading payments…</main>}><NativePayment /></Suspense>;
}
