import { useCallback, useEffect, useState } from "react";
import { Modal } from "../ui/Modal";
import { readJsonResponse } from "./http";

export type BackupInfo = {
  id: string;
  savedAt: number;
  bytes: number;
  revision: string;
};

type BackupsModalProps = {
  /** Project-relative path, e.g. games/pet-cafe/levels/beach.ts */
  file: string;
  fileLabel: string;
  onClose: () => void;
  onRestored: () => void;
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function BackupsModal({
  file,
  fileLabel,
  onClose,
  onRestored,
}: BackupsModalProps) {
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/backups?file=${encodeURIComponent(file)}`,
        { cache: "no-store" }
      );
      const data = await readJsonResponse<{ backups: BackupInfo[] }>(res);
      setBackups(data.backups);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [file]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleRestore(backup: BackupInfo) {
    if (
      !window.confirm(
        `Restore backup from ${new Date(backup.savedAt).toLocaleString()}? The current file is backed up first.`
      )
    ) {
      return;
    }
    setBusyId(backup.id);
    setError("");
    try {
      const res = await fetch("/api/backups/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file, backupId: backup.id }),
      });
      await readJsonResponse<{ ok: true; revision: string }>(res);
      onRestored();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Modal
      title="Recovery backups"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="ui-modal-btn"
            onClick={() => void load()}
            disabled={loading || busyId !== null}
          >
            Refresh
          </button>
          <button type="button" className="ui-modal-btn" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      <p className="ui-modal-note">
        Saved recovery snapshots for <strong>{fileLabel}</strong>. Restoring
        reloads the file from disk.
      </p>
      {error && <div className="workflow-modal-error">{error}</div>}
      {loading ? (
        <p className="ui-modal-note">Loading backups…</p>
      ) : backups.length === 0 ? (
        <p className="ui-modal-note">No recovery backups yet.</p>
      ) : (
        <div className="workflow-backup-list">
          {backups.map((backup) => (
            <div key={backup.id} className="workflow-backup-row">
              <div>
                <strong>{new Date(backup.savedAt).toLocaleString()}</strong>
                <span>
                  {formatBytes(backup.bytes)} · revision{" "}
                  {backup.revision.slice(0, 12)}
                </span>
              </div>
              <button
                type="button"
                className="ui-modal-btn"
                disabled={busyId !== null}
                onClick={() => void handleRestore(backup)}
              >
                {busyId === backup.id ? "Restoring…" : "Restore"}
              </button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
