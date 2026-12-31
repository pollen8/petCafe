import { Modal } from "../ui/Modal";

type ConflictModalProps = {
  fileLabel: string;
  busy?: boolean;
  onReload: () => void;
  onOverwrite: () => void;
  onCancel: () => void;
};

export function ConflictModal({
  fileLabel,
  busy = false,
  onReload,
  onOverwrite,
  onCancel,
}: ConflictModalProps) {
  return (
    <Modal
      title="File changed on disk"
      onClose={onCancel}
      footer={
        <>
          <button
            type="button"
            className="ui-modal-btn"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="ui-modal-btn"
            onClick={onReload}
            disabled={busy}
          >
            Reload from disk
          </button>
          <button
            type="button"
            className="ui-modal-btn ui-modal-danger"
            onClick={onOverwrite}
            disabled={busy}
          >
            {busy ? "Saving…" : "Overwrite disk copy"}
          </button>
        </>
      }
    >
      <p className="ui-modal-note">
        <strong>{fileLabel}</strong> changed on disk after you opened it.
        Nothing was overwritten.
      </p>
      <p className="ui-modal-note">
        Reload to discard your local changes and use the disk version, or
        overwrite the disk copy with your current editor state. The previous
        disk version is kept as a recovery backup.
      </p>
    </Modal>
  );
}
