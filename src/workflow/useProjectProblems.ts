import { useCallback, useEffect, useState } from "react";
import type { ValidationIssue } from "../validation/projectValidator";
import { readJsonResponse } from "./http";

export function useProjectProblems() {
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/problems", { cache: "no-store" });
      const data = await readJsonResponse<{
        gameId: string;
        issues: ValidationIssue[];
      }>(res);
      setIssues(data.issues);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { issues, loading, error, refresh };
}
