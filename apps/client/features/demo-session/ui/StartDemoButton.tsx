'use client';

import { Button, type ButtonProps } from '@repo/ui-core';
import { Loader2, Play } from 'lucide-react';

import { useDemoActions } from '../model/useDemoSession';

import { trackEvent } from '@/shared/lib';

type StartDemoButtonProps = Omit<ButtonProps, 'onClick'> & {
  location: string;
  label?: string;
};

export const StartDemoButton = ({ location, label = '로그인 없이 체험하기', children, ...props }: StartDemoButtonProps) => {
  const { startDemo } = useDemoActions();

  return (
    <Button
      type="button"
      disabled={startDemo.isPending || props.disabled}
      onClick={() => {
        trackEvent('cta_click', { location, destination: '/demo' });
        startDemo.mutate();
      }}
      {...props}
    >
      {startDemo.isPending ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <Play aria-hidden="true" className="size-3.5" />}
      <span>{startDemo.isPending ? '체험 준비 중…' : (children ?? label)}</span>
    </Button>
  );
};
