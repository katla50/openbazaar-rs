import type { ReactNode } from "react";
import { t } from "../i18n";

export function PageHeading({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <header className="ob-page-heading"><div><h1>{t(title)}</h1>{description && <p>{t(description)}</p>}</div>{action && <div className="ob-page-heading-action">{action}</div>}</header>;
}
