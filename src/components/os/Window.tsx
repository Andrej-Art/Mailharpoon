import clsx from "clsx";
import type { ReactNode } from "react";

/** Section card. The title is shown as a small eyebrow unless the section already has a heading saying the same. */
export function Window({
  title,
  children,
  className,
  bodyClassName,
  id,
  as: Tag = "section",
  labelledBy,
  hideTitle = false,
}: {
  title: string;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
  as?: "section" | "div" | "article" | "aside";
  labelledBy?: string;
  hideTitle?: boolean;
}) {
  return (
    <Tag id={id} className={clsx("win scroll-mt-20", className)} aria-labelledby={labelledBy}>
      <div className={clsx("p-5 sm:p-8", bodyClassName)}>
        {!hideTitle && <p className="eyebrow mb-3">{title}</p>}
        {children}
      </div>
    </Tag>
  );
}
