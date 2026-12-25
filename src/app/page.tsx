import { Suspense } from "react";
import PiennoloApp from "@/components/piennolo/piennolo-app";

export default function Home() {
  return (
    <Suspense fallback={<div className="pn-loading" role="status">Carico la lavagna…</div>}>
      <PiennoloApp />
    </Suspense>
  );
}
