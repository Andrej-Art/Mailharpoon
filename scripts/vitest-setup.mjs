// The tests read pages in the worker as it is now, never in one left over from an earlier build.
import { buildPageWorker } from "./build-page-worker.mjs";

export default async function setup() {
  await buildPageWorker();
}
