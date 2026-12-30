import "./ui.css";

type TopRightLogoProps = {
  href: string;
  label: string;
  title?: string;
  className?: string;
};

export function TopRightLogo({
  href,
  label,
  title,
  className,
}: TopRightLogoProps) {
  return (
    <a
      className={`ui-top-right-logo${className ? ` ${className}` : ""}`}
      href={href}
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
