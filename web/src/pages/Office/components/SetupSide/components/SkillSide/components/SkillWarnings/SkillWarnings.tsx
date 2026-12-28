type Props = { title: string; warnings: string[] };

export const SkillWarnings = ({ title, warnings }: Props) =>
  warnings.length > 0 && (
    <section className='shared skill-warnings' aria-label={title}>
      <b>{title}</b>
      <ul>
        {warnings.map((warning) => (
          <li key={warning}>{warning}</li>
        ))}
      </ul>
    </section>
  );
