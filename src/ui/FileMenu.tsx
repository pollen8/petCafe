import { useEffect, useRef, useState } from "react";
import "./ui.css";

export type FileMenuItem =
  | {
      label: string;
      shortcut?: string;
      disabled?: boolean;
      onSelect: () => void;
    }
  | { divider: true };

type FileMenuProps = {
  items: FileMenuItem[];
  label?: string;
};

export function FileMenu({ items, label = "File" }: FileMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(e: PointerEvent) {
      const target = e.target;
      if (
        target instanceof Node &&
        rootRef.current &&
        !rootRef.current.contains(target)
      ) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div className="ui-file-menu" ref={rootRef}>
      <button
        type="button"
        className={`ui-file-menu-trigger ${open ? "open" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {label}
        <span className="ui-file-menu-caret">▾</span>
      </button>
      {open && (
        <div className="ui-file-menu-popover" role="menu">
          {items.map((item, index) =>
            "divider" in item ? (
              <div
                key={`divider-${index}`}
                className="ui-file-menu-divider"
                role="separator"
              />
            ) : (
              <button
                key={item.label}
                type="button"
                className="ui-file-menu-item"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                <span>{item.label}</span>
                {item.shortcut && (
                  <span className="ui-file-menu-shortcut">{item.shortcut}</span>
                )}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
