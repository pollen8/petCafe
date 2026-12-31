import "./ui.css";

type TopRightLogoProps = {
  href: string;
  label: string;
  title?: string;
  className?: string;
  newTab?: boolean;
};

export function TopRightLogo({
  href,
  label,
  title,
  className,
  newTab = false,
}: TopRightLogoProps) {
  return (
    <a
      className={`ui-top-right-logo${className ? ` ${className}` : ""}`}
      href={href}
      target={newTab ? "_blank" : undefined}
      rel={newTab ? "noopener noreferrer" : undefined}
      title={title ?? label}
      aria-label={title ?? label}
    >
      <span className="ui-app-logo" aria-hidden="true">
        ✦
      </span>
      <strong>{label}</strong>
    </a>
  );
}
