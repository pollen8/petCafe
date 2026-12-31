import { useState } from "react";
import type { ValidationIssue } from "../validation/projectValidator";
import type { ProblemLink } from "./links";
import "./workflow.css";

type ProblemsPanelProps = {
  issues: ValidationIssue[];
  linksForIssue?: (issue: ValidationIssue) => ProblemLink[];
  onSelectIssue?: (issue: ValidationIssue) => void;
  onRefresh?: () => void;
  loading?: boolean;
  title?: string;
  defaultOpen?: boolean;
};

export function ProblemsPanel({
  issues,
  linksForIssue,
  onSelectIssue,
  onRefresh,
  loading = false,
  title = "Problems",
  defaultOpen = false,
}: ProblemsPanelProps) {
  const [open, setOpen] = useState(defaultOpen);
  const errors = issues.filter((issue) => issue.severity === "error");
  const warnings = issues.filter((issue) => issue.severity === "warning");

  return (
    <section
      className={`workflow-problems${open ? " open" : ""}`}
      aria-label={title}
    >
      <div className="workflow-problems-head">
        <button
          type="button"
          className="workflow-problems-toggle"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
        >
          <span className="workflow-problems-caret" aria-hidden="true">
            {open ? "▾" : "▸"}
          </span>
          <strong>{title}</strong>
          <span className="workflow-problem-count error">
            {errors.length} error{errors.length === 1 ? "" : "s"}
          </span>
          <span className="workflow-problem-count warning">
            {warnings.length} warning{warnings.length === 1 ? "" : "s"}
          </span>
        </button>
        {onRefresh && (
          <button
            type="button"
            className="workflow-problems-refresh"
            onClick={onRefresh}
            disabled={loading}
          >
            {loading ? "Checking…" : "Refresh"}
          </button>
        )}
      </div>
      {open && (
        <div className="workflow-problems-list">
          {issues.length === 0 ? (
            <p className="workflow-problems-empty">
              No validation problems found.
            </p>
          ) : (
            issues.map((issue, index) => {
              const links = linksForIssue?.(issue) ?? [];
              const location = [issue.file, issue.path]
                .filter(Boolean)
                .join(":");
              return (
                <div
                  key={`${issue.code}-${issue.file ?? ""}-${issue.path ?? ""}-${index}`}
                  className={`workflow-problem ${issue.severity}`}
                >
                  <button
                    type="button"
                    className="workflow-problem-main"
                    onClick={() => onSelectIssue?.(issue)}
                    disabled={!onSelectIssue}
                    title={location || issue.code}
                  >
                    <span className="workflow-problem-severity">
                      {issue.severity === "error" ? "✕" : "!"}
                    </span>
                    <span className="workflow-problem-text">
                      <strong>{issue.message}</strong>
                      <small>
                        {issue.code}
                        {location ? ` · ${location}` : ""}
                      </small>
                    </span>
                  </button>
                  {links.length > 0 && (
                    <span className="workflow-problem-links">
                      {links.map((link) =>
                        link.href ? (
                          <a key={link.label} href={link.href}>
                            {link.label}
                          </a>
                        ) : (
                          <button
                            key={link.label}
                            type="button"
                            onClick={link.onClick}
                          >
                            {link.label}
                          </button>
                        )
                      )}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}
