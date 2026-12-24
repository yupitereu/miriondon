const AMOUNT_PATTERN = /^(?:(?:예상\s*)?(?:적립(?:\s*포인트)?|할인|실결제|합계)\s*[:·]?\s*)?(?:₩\s*)?[+−-]?\s*(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?\s*(?:원|P|포인트)$/i;
const BARE_AMOUNT_PATTERN = /^[+−-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/;
const IGNORED_SELECTOR = 'textarea, select, [contenteditable="true"], [data-calculator]';

const getAmount = (element: Element): number | null => {
  const explicitValue = element.getAttribute('data-calculator-value');
  if (explicitValue?.trim()) {
    const amount = Number(explicitValue);
    return Number.isFinite(amount) ? amount : null;
  }

  const text = element instanceof HTMLInputElement
    ? element.value.replace(/\s+/g, ' ').trim()
    : (element.textContent ?? '').replace(/\s+/g, ' ').trim();
  const match = text.match(AMOUNT_PATTERN);
  if (!match && !BARE_AMOUNT_PATTERN.test(text)) return null;
  const digits = (match?.[0] ?? text).replace('−', '-').replace(/[^\d.-]/g, '');
  const amount = Number(digits);
  return Number.isFinite(amount) ? amount : null;
};

export function startAmountPicker(root: HTMLElement, onPick: (amount: number, key: Element) => void): () => void {
  const findAmount = (target: EventTarget | null) => {
    if (!(target instanceof Element) || target.closest(IGNORED_SELECTOR)) return null;
    const input = target.closest('input');
    if (input) {
      const amount = getAmount(input);
      return amount === null ? null : { element: input, amount };
    }
    let element: Element | null = target;
    while (element && element !== root && getAmount(element) === null) {
      if (element instanceof HTMLButtonElement || (element.textContent?.length ?? 0) > 60) return null;
      element = element.parentElement;
    }
    if (!element || element === root || element.closest(IGNORED_SELECTOR)) return null;
    const amount = getAmount(element);
    return amount === null ? null : { element, amount };
  };
  const pick = (element: Element, amount: number) => {
    if (element.hasAttribute('data-amount-picker-active')) element.removeAttribute('data-amount-picker-active');
    else element.setAttribute('data-amount-picker-active', 'true');
    onPick(amount, element);
  };
  let touch: { id: number; x: number; y: number } | null = null;
  let suppressClick: { element: Element; until: number } | null = null;
  const handleTouchStart = (event: TouchEvent) => {
    if (event.touches.length !== 1 || event.changedTouches.length !== 1) {
      touch = null;
      return;
    }
    const point = event.changedTouches.item(0);
    if (!point) return;
    touch = { id: point.identifier, x: point.clientX, y: point.clientY };
  };
  const handleTouchEnd = (event: TouchEvent) => {
    if (!touch) return;
    const start = touch;
    touch = null;
    const point = Array.from(event.changedTouches).find((item) => item.identifier === start.id);
    if (!point || Math.hypot(point.clientX - start.x, point.clientY - start.y) > 12) return;
    const found = findAmount(event.target);
    if (!found) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    pick(found.element, found.amount);
    suppressClick = { element: found.element, until: Date.now() + 800 };
  };
  const handleClick = (event: MouseEvent) => {
    const target = event.target;
    const found = findAmount(target);
    if (!found) return;
    if (suppressClick && suppressClick.until >= Date.now() && suppressClick.element === found.element) {
      suppressClick = null;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      return;
    }
    suppressClick = null;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    pick(found.element, found.amount);
  };

  root.addEventListener('touchstart', handleTouchStart, { capture: true, passive: true });
  root.addEventListener('touchend', handleTouchEnd, { capture: true, passive: false });
  root.addEventListener('click', handleClick, true);
  return () => {
    root.removeEventListener('touchstart', handleTouchStart, true);
    root.removeEventListener('touchend', handleTouchEnd, true);
    root.removeEventListener('click', handleClick, true);
    root.querySelectorAll('[data-amount-picker-active]').forEach((element) => element.removeAttribute('data-amount-picker-active'));
  };
}
