/** Whether the file has a top part, with the settings between two `---`. */
export const hasTop = (text: string): boolean =>
  /^\uFEFF?---\r?\n(?:[\s\S]*?\r?\n)---/.test(text);
