'use client';

import { Dialog, DialogContent, DialogTitle } from '@repo/ui-core';
import { ZoomIn } from 'lucide-react';
import Image from 'next/image';
import { useState } from 'react';

import type { GuideTutorialStep } from '../model/guide-types';

const WIDTH = 412;
const HEIGHT = 860;

type ScreenProps = Pick<GuideTutorialStep, 'screen' | 'targets' | 'title'>;

const MarkedScreen = ({ screen, targets, title }: ScreenProps) => (
  <span className="relative block w-full">
    <Image unoptimized src={`/guides/${screen}.jpg`} alt={title} width={824} height={1720} className="block h-auto w-full" />
    {targets.map(({ label, rect: [x, y, width, height] }, index) => {
      // 표시가 가장자리나 입력값을 가리지 않도록 여백이 많은 쪽에 번호를 단다.
      const adjacent = targets.some(({ rect: [otherX, otherY, otherW, otherH] }, i) => {
        if (i === index || otherY + otherH <= y || otherY >= y + height) return false;
        return x >= 48 ? otherX < x && x - otherX - otherW < 48 : otherX > x && otherX - x - width < 48;
      });
      const corner = adjacent || (x < 48 && width > 200) || (height >= 36 && y >= 750);
      const position = corner ? 'right-1 top-0' : x >= 48 ? 'right-full mr-1 top-1/2' : 'left-full ml-1 top-1/2';
      return (
        <span
          key={label}
          aria-hidden="true"
          className="absolute rounded-lg border-2 border-expense ring-2 ring-white"
          style={{ left: `${(100 * (x - 4)) / WIDTH}%`, top: `${(100 * (y - 4)) / HEIGHT}%`, width: `${(100 * (width + 8)) / WIDTH}%`, height: `${(100 * (height + 8)) / HEIGHT}%` }}
        >
          <span className={`absolute grid size-5 -translate-y-1/2 place-items-center rounded-full bg-expense text-xs font-extrabold text-white ring-2 ring-white ${position}`}>{index + 1}</span>
        </span>
      );
    })}
  </span>
);

export const GuideScreen = (props: ScreenProps) => {
  const [open, setOpen] = useState(false);
  // 본문에는 조작할 곳과 주변 항목만, 확대창에는 같은 표시를 붙인 전체 화면을 보여 준다.
  const top = Math.max(0, Math.min(...props.targets.map(({ rect }) => rect[1])) - 142);
  const end = Math.min(HEIGHT, Math.max(...props.targets.map(({ rect }) => rect[1] + rect[3])) + 90);
  return (
    <figure className="mx-auto w-full max-w-[412px] min-w-0">
      <button
        type="button"
        aria-label={props.title + ' 전체 화면 보기'}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="group block w-full cursor-zoom-in overflow-hidden rounded-2xl border border-border bg-card text-left shadow-sm"
      >
        <span
          className="block overflow-hidden"
          style={{
            aspectRatio: `${WIDTH}/${end - top}`,
            maskImage: `linear-gradient(to bottom, ${top > 0 ? 'transparent' : 'black'}, black 18px, black calc(100% - 18px), ${end < HEIGHT ? 'transparent' : 'black'})`
          }}
        >
          <span className="block" style={{ marginTop: `-${(100 * top) / WIDTH}%` }}>
            <MarkedScreen {...props} />
          </span>
        </span>
        <span className="flex min-h-11 items-center justify-center gap-1.5 border-t border-border text-sm font-bold text-primary group-hover:bg-primary-tint">
          <ZoomIn className="size-4" aria-hidden />
          전체 화면 보기
        </span>
      </button>
      <figcaption className="mt-3 flex flex-wrap justify-center gap-x-3 gap-y-2 text-xs font-semibold text-muted-foreground">
        {props.targets.map(({ label }, index) => (
          <span className="inline-flex items-center gap-1.5" key={label}>
            <span className="grid size-4 place-items-center rounded-full bg-expense text-[11px] font-bold text-white">{index + 1}</span>
            {label}
          </span>
        ))}
      </figcaption>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined} className="max-h-[92dvh] max-w-[480px] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0">
          <DialogTitle className="border-b border-border py-4 pr-12 pl-4 text-base break-keep">{props.title}</DialogTitle>
          <div className="min-h-0 overflow-y-auto overscroll-contain" tabIndex={0}>
            <MarkedScreen {...props} />
          </div>
        </DialogContent>
      </Dialog>
    </figure>
  );
};
