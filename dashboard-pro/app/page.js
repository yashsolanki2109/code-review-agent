import App from "./App";
import { listProjects, listCycles, listFindings, metrics } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default function Page() {
  const initial = {
    projects: listProjects(),
    cycles: listCycles(),
    findings: listFindings(),
    metrics: metrics(),
  };
  return <App initial={initial} />;
}
