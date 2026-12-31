/** Not exported by the folder: only `QueryView` knows that there is no data. */
export function EmptyState({ text }: { text: string }) {
  return <p>{text}</p>;
}
