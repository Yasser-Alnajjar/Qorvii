type Props = {
  title: string;
  milestone: string;
  description?: string;
};

/** Stand-in for a page that a later milestone builds. */
export function Placeholder({ title, milestone, description }: Props) {
  return (
    <>
      <header className="page-header">
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </header>
      <div className="page-body">
        <div className="empty-state">Arrives in {milestone}.</div>
      </div>
    </>
  );
}
