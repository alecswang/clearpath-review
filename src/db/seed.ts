import "@/lib/load-env";
import { claudeIsConfigured } from "@/lib/claude";
import { precheckSamples, resetSampleData } from "./sample/reset";

await resetSampleData();
console.log("Sample data is ready.");
if (claudeIsConfigured()) console.log("Running Claude on the sample queue. This takes about a minute.");
await precheckSamples();
process.exit(0);
