export default function Panel({
  title,
  children,
  className = "",
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`ui-rise rounded-3xl bg-white p-5 shadow-sm ${className}`}
    >
      <h3 className="mb-3 text-base font-bold text-slate-900">{title}</h3>
      <div>{children}</div>
    </section>
  );
}