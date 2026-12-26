import { useEffect, useState } from "react";

// Runs a load function when a page opens, and again when one of the needs changes.
export function useLoad(load: () => Promise<void>, needs: unknown[]) {
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let isOld = false; // the page is gone or needs something else, so ignore the error
    setError("");
    load().catch((problem: Error) => !isOld && setError(problem.message));
    return () => {
      isOld = true;
    };
  }, [...needs, tries]);
  return { error, retry: () => setTries(tries + 1) };
}
