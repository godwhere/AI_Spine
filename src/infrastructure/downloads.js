export function saveDownload(bytes, name, type = "application/zip") {
  const url = URL.createObjectURL(new Blob([bytes], { type })), anchor = document.createElement("a");
  anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
