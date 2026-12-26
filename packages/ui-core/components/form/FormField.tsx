import { useId, type ReactNode } from 'react';

import { cn } from '../../lib/utils';

const renderFormLabel = (label: ReactNode): ReactNode => {
  if (typeof label !== 'string') return label;
  const match = label.match(/^(.*?)(\s*\(선택\))$/);
  if (!match) return label;
  return (
    <>
      {match[1]}
      <span className="ml-1 text-[11px] font-normal text-muted-foreground">(선택)</span>
    </>
  );
};

/** 단일 입력 컨트롤의 레이블과 간격을 공통 규격으로 렌더링한다. */
export const FormField = ({ label, children, help, id: providedId, className }: {
  label: ReactNode;
  children: (id: string) => ReactNode;
  help?: ReactNode;
  id?: string;
  className?: string;
}) => {
  const generatedId = useId();
  const id = providedId ?? generatedId;

  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <div className="flex min-h-5 items-center gap-1">
        <label htmlFor={id} className="text-xs font-semibold text-foreground">
          {renderFormLabel(label)}
        </label>
        {help}
      </div>
      {children(id)}
    </div>
  );
};
