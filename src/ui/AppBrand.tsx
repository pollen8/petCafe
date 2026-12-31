import { useEffect, useRef, useState, type MouseEvent } from "react";
import "./ui.css";

type AppId = "games" | "editor" | "designer" | "quests";

const APP_ORDER: AppId[] = ["games", "editor", "designer", "quests"];

const APPS: Record<
  AppId,
  { href: string; label: string; sub: string }
> = {
  games: { href: "/games", label: "Games", sub: "projects & library" },
  editor: { href: "/editor", label: "Map Editor", sub: "level studio" },
  designer: { href: "/designer", label: "Designer", sub: "pixel studio" },
  quests: { href: "/quests", label: "Quest Studio", sub: "quest manager" },
};

type AppBrandProps = {
  current: AppId;
  dirty?: boolean;
  gameName?: string;
};

export function AppBrand({ current, dirty = false, gameName }: AppBrandProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const app = APPS[current];

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(e: globalThis.MouseEvent) {
      if (
        rootRef.current &&
        e.target instanceof Node &&
        !rootRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleLinkClick(e: MouseEvent<HTMLAnchorElement>, label: string) {
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey
    ) {
      return;
    }
    if (
      dirty &&
      !window.confirm(
        `You have unsaved changes. Switch to ${label} and discard them?`
      )
    ) {
      e.preventDefault();
      return;
    }
    setOpen(false);
  }

  return (
    <div className="ui-app-switch" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="ui-app-brand"
        onClick={() => setOpen((value) => !value)}
        title="Switch application"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${app.label}. Switch application`}
      >
        <span className="ui-app-logo" aria-hidden="true">
          ✦
        </span>
        <strong>{app.label}</strong>
        <span className="ui-app-sub">{app.sub}</span>
        {gameName ? (
          <span className="ui-app-game" title={`Active game: ${gameName}`}>
            {gameName}
          </span>
        ) : null}
        <span className="ui-app-swap" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <div className="ui-app-menu" role="menu" aria-label="Switch application">
          {APP_ORDER.map((id) => {
            const target = APPS[id];
            const isCurrent = id === current;
            return (
              <a
                key={id}
                className={`ui-app-menu-item${isCurrent ? " active" : ""}`}
                href={target.href}
                role="menuitem"
                aria-current={isCurrent ? "page" : undefined}
                onClick={(e) => {
                  if (isCurrent) {
                    e.preventDefault();
                    setOpen(false);
                    return;
                  }
                  handleLinkClick(e, target.label);
                }}
              >
                <span className="ui-app-menu-check" aria-hidden="true">
                  {isCurrent ? "✓" : ""}
                </span>
                <span className="ui-app-menu-text">
                  <strong>{target.label}</strong>
                  <span>{target.sub}</span>
                </span>
              </a>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
