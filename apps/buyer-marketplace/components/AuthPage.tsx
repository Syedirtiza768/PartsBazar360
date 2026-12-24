/** The frame shared by sign-in, sign-up and password pages. */
export function AuthPage({ title, intro, children, footer }: {
  title: string;
  intro?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-md gutter pb-16 pt-8 lg:pt-14">
      <h1 className="page-title">{title}</h1>
      {intro && <p className="mt-2 text-graphite-700">{intro}</p>}
      {children && <div className="mt-6">{children}</div>}
      {footer && <p className="mt-6">{footer}</p>}
    </div>
  );
}

export function FormError({ children }: { children: React.ReactNode }) {
  return children ? <p role="alert" className="font-medium text-red-700">{children}</p> : null;
}
