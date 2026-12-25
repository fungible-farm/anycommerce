/** Hands a text file to the browser's downloads. */
export function download(name: string, text: string, type = 'text/csv;charset=utf-8') {
  // the byte order mark tells spreadsheets that it is UTF-8
  const url = URL.createObjectURL(new Blob(['\ufeff', text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
