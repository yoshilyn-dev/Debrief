type Props = {
  text: string;
  onText: (text: string) => void;
  onSearch: (text: string) => void;
};

export const OnlineTools = ({ text, onText, onSearch }: Props) => (
  <form
    className='skills-find'
    onSubmit={(event) => {
      event.preventDefault();
      onSearch(text.trim());
    }}
  >
    <input
      type='search'
      aria-label='Find a skill online, or paste a GitHub link'
      placeholder='Find, or paste a GitHub link'
      spellCheck={false}
      value={text}
      onChange={({ target }) => {
        onText(target.value);
        if (!target.value.trim()) onSearch('');
      }}
    />
    <button type='submit' className='button line'>
      Search
    </button>
  </form>
);
