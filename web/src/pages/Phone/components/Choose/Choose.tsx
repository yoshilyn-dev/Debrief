type Props = {
  label: string;
  value: string;
  options: { value: string; name: string }[];
  onChange: (value: string) => void;
};

/** The phone's own list, which is easier to hit than one drawn by us. */
export const Choose = ({ label, value, options, onChange }: Props) => (
  <select
    className='phone-choose'
    aria-label={label}
    value={value}
    onChange={(event) => onChange(event.target.value)}
  >
    {options.map((option) => (
      <option key={option.value} value={option.value}>
        {option.name}
      </option>
    ))}
  </select>
);
