import type { MouseEvent } from "react";
import "./ui.css";

type AppId = "editor" | "designer" | "quests";

const APPS: Record<
  AppId,
  { href: string; label: string; sub: string }
> = {
  editor: { href: "/editor", label: "Map Editor", sub: "level studio" },
  designer: { href: "/designer", label: "Designer", sub: "pixel studio" },
  quests: { href: "/quests", label: "Quest Studio", sub: "quest manager" },
};

const SWAP_TARGET: Record<AppId, AppId> = {
  editor: "designer",
  designer: "editor",
  quests: "editor",
};

type AppBrandProps = {
  current: AppId;
  dirty?: boolean;
};

export function AppBrand({ current, dirty = false }: AppBrandProps) {
  const app = APPS[current];
  const targetId = SWAP_TARGET[current];
  const target = APPS[targetId];

  function handleClick(e: MouseEvent<HTMLAnchorElement>) {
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
        `You have unsaved changes. Switch to ${target.label} and discard them?`
      )
    ) {
      e.preventDefault();
    }
  }

  return (
    <a
      className="ui-app-brand"
      href={target.href}
      onClick={handleClick}
      title={`Switch to ${target.label}`}
      aria-label={`${app.label}. Switch to ${target.label}`}
    >
      <span className="ui-app-logo" aria-hidden="true">
        ✦
      </span>
      <strong>{app.label}</strong>
      <span className="ui-app-sub">{app.sub}</span>
      <span className="ui-app-swap" aria-hidden="true">
        ⇄
      </span>
    </a>
  );
}
