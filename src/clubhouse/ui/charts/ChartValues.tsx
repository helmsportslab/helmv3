/** Keep the graph's reading order and its units. A missing observation is not zero. */
export function ChartValues({ title, headings, rows }: {
  title: string;
  headings: readonly string[];
  rows: readonly (readonly (string | null)[])[];
}) {
  if (!rows.length) return null;
  return (
    <details className="ch-values" data-ch-no-open="">
      <summary data-ctl="CTL-P000-063">{title}</summary>
      <table aria-label={title}>
        <thead>
          <tr>{headings.map((name) => <th key={name} scope="col">{name}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(([label, ...values], i) => (
            <tr key={i}>
              <th scope="row">{label}</th>
              {values.map((value, j) => <td key={headings[j + 1]}>{value ?? 'Not available'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
