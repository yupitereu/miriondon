const AMOUNT_PATTERN = /^(?:(?:예상\s*)?(?:적립(?:\s*포인트)?|할인|실결제|합계)\s*[:·]?\s*)?(?:₩\s*)?[+−-]?\s*(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?\s*(?:원|P|포인트)$/i;
const IGNORED_SELECTOR = 'input, textarea, select, [contenteditable="true"], [data-calculator]';

const getAmount = (element: Element): number | null => {
  const explicitValue = element.getAttribute('data-calculator-value');
  if (explicitValue?.trim()) {
    const amount = Number(explicitValue);
    return Number.isFinite(amount) ? amount : null;
  }

  const match = (element.textContent ?? '').replace(/\s+/g, ' ').trim().match(AMOUNT_PATTERN);
  if (!match) return null;
  const digits = match[0].replace('−', '-').replace(/[^\d.-]/g, '');
  const amount = Number(digits);
  return Number.isFinite(amount) ? amount : null;
};

export function startAmountPicker(root: HTMLElement, onPick: (amount: number, key: Element) => void): () => void {
  const handleClick = (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof Element) || target.closest(IGNORED_SELECTOR)) return;
    let amountElement: Element | null = target;
    while (amountElement && amountElement !== root && getAmount(amountElement) === null) {
      if (amountElement instanceof HTMLButtonElement || (amountElement.textContent?.length ?? 0) > 60) return;
      amountElement = amountElement.parentElement;
    }
    if (!amountElement || amountElement === root || amountElement.closest(IGNORED_SELECTOR)) return;
    const amount = getAmount(amountElement);
    if (amount === null) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (amountElement.hasAttribute('data-amount-picker-active')) amountElement.removeAttribute('data-amount-picker-active');
    else amountElement.setAttribute('data-amount-picker-active', 'true');
    onPick(amount, amountElement);
  };

  root.addEventListener('click', handleClick, true);
  return () => {
    root.removeEventListener('click', handleClick, true);
    root.querySelectorAll('[data-amount-picker-active]').forEach((element) => element.removeAttribute('data-amount-picker-active'));
  };
}
