import { names } from "../names";

export const fileName = (line: string) => `${names.title}, ${line}.png`.replace(/[\s,]+/g, "-").toLowerCase();

export function saveFile(file: Blob, line: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = fileName(line);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
