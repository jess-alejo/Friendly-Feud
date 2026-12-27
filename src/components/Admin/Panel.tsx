import { ChevronDown } from "lucide-react";
import { ReactNode } from "react";

interface PanelProps {
  title?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
  id?: string;
  /** Less padding, for the narrow column beside the stage. */
  compact?: boolean;
  /** With onToggle, the title is a button that shows or hides the content. */
  open?: boolean;
  onToggle?: () => void;
}

export default function Panel({
  title,
  icon,
  actions,
  className = "",
  children,
  id,
  compact = false,
  open = true,
  onToggle,
}: PanelProps) {
  const heading = (
    <>
      {icon}
      {title}
    </>
  );

  return (
    <section
      id={id}
      className={`rounded-2xl border-2 border-secondary-500 bg-secondary-200 shadow-sm ${compact ? "px-3 py-1.5" : "p-4"} ${className}`}
    >
      {(title || actions) && (
        <div
          className={`flex flex-row items-center justify-between gap-2 ${open ? (compact ? "mb-1.5" : "mb-3") : ""}`}
        >
          <h2
            className={`flex flex-row items-center gap-2 font-bold text-foreground ${compact ? "text-sm" : "text-lg"}`}
          >
            {onToggle ? (
              <button
                type="button"
                aria-expanded={open}
                className="flex flex-row items-center gap-1.5 py-1 text-left hover:opacity-70"
                onClick={onToggle}
              >
                {heading}
                <ChevronDown size={18} className={open ? "rotate-180" : ""} />
              </button>
            ) : (
              heading
            )}
          </h2>
          {actions}
        </div>
      )}
      {open && children}
    </section>
  );
}
