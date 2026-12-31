const roundResult = (value: number): number => {
  if (!Number.isFinite(value)) return value;

  const rounded = Number(value.toPrecision(15));
  return Object.is(rounded, -0) ? 0 : rounded;
};

/** 계산기 입력을 안전하게 해석하고, 불완전하거나 잘못된 식은 null로 돌려줌 */
export const calculate = (expression: string): number | null => {
  const tokens = expression.match(/(?:\d+\.?\d*|\.\d+)|[+\-*/()%]/g) ?? [];
  if (!tokens.length || tokens.join('') !== expression.replace(/\s/g, '')) return null;

  let position = 0;
  const peek = () => tokens[position];
  const consume = () => tokens[position++];

  const parseExpression = (): number | null => {
    let value = parseTerm();
    if (value === null) return null;

    while (peek() === '+' || peek() === '-') {
      const operator = consume();
      const right = parseTerm();
      if (right === null) return null;
      value = roundResult(operator === '+' ? value + right : value - right);
    }

    return value;
  };

  const parseTerm = (): number | null => {
    let value = parseUnary();
    if (value === null) return null;

    while (peek() === '*' || peek() === '/') {
      const operator = consume();
      const right = parseUnary();
      if (right === null || (operator === '/' && right === 0)) return null;
      value = roundResult(operator === '*' ? value * right : value / right);
    }

    return value;
  };

  const parseUnary = (): number | null => {
    if (peek() === '+' || peek() === '-') {
      const negative = consume() === '-';
      const value = parseUnary();
      return value === null ? null : roundResult(negative ? -value : value);
    }

    return parsePostfix();
  };

  const parsePostfix = (): number | null => {
    let value = parsePrimary();
    if (value === null) return null;

    while (peek() === '%') {
      consume();
      value = roundResult(value / 100);
    }

    return value;
  };

  const parsePrimary = (): number | null => {
    if (peek() === '(') {
      consume();
      const value = parseExpression();
      if (value === null || consume() !== ')') return null;
      return value;
    }

    const token = consume();
    if (!token || !/^\d+\.?\d*$|^\.\d+$/.test(token)) return null;
    const value = Number(token);
    return Number.isFinite(value) ? value : null;
  };

  const result = parseExpression();
  return result !== null && position === tokens.length && Number.isFinite(result) ? roundResult(result) : null;
};

/** 계산 결과를 천 단위 구분 기호가 있는 문자열로 표시 */
export const formatCalculation = (value: number): string => {
  if (!Number.isFinite(value)) return '';

  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 12 }).format(roundResult(value));
};

export const calculatorKeys = ['AC', '(', ')', '⌫', '7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', '%', '+'];
export const formatExpression = (value: string) =>
  value
    .replaceAll('*', '×')
    .replaceAll('/', '÷')
    .replace(/\d+(?:\.\d*)?/g, (n) => n.replace(/^\d+/, (i) => i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')));
