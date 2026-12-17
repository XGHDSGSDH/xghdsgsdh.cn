const status = document.getElementById('tool-feedback')!;
document.querySelector<HTMLFieldSetElement>('#tool-controls')!.disabled = false;

export function feedback(message = '', error = false) {
  status.classList.toggle('error', error);
  status.textContent = message;
}

export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    feedback('已复制到剪贴板。');
  } catch {
    feedback('浏览器未允许复制，请手动选择并复制。', true);
  }
}
