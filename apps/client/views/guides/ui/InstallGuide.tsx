import { EllipsisVertical, Monitor, Share } from 'lucide-react';
import Image, { type StaticImageData } from 'next/image';
import Link from 'next/link';

import add from '@/public/guides/browser-add.png';
import confirm from '@/public/guides/browser-confirm.png';
import desktop from '@/public/guides/browser-desktop.png';
import home from '@/public/guides/browser-home.png';
import install from '@/public/guides/browser-install.png';
import menu from '@/public/guides/browser-menu.png';
import more from '@/public/guides/browser-more.png';
import share from '@/public/guides/browser-share.png';

type Step = {
  title: string;
  text: string;
  image: StaticImageData;
  // 원본 화면에 대한 백분율 좌표로, 화면 크기가 달라져도 표시가 버튼을 따라간다.
  highlight: [number, number, number, number];
};

const platforms: { id: string; name: string; icon: typeof Monitor; steps: Step[]; tip: string }[] = [
  {
    id: 'ios',
    name: '아이폰 · Safari',
    icon: Share,
    steps: [
      {
        title: '주소창 옆에서 공유 열기',
        text: '네모 위로 화살표가 나오는 공유 아이콘을 누르세요. 아이콘이 없다면 주소창 옆 페이지 메뉴를 먼저 열고 ‘공유’를 누르세요.',
        image: share,
        highlight: [42, 37, 16, 46]
      },
      { title: '‘홈 화면에 추가’ 선택하기', text: '공유 목록을 위로 밀어 보세요. 앱 아이콘이 줄지어 있는 곳 아래에서 네모 안에 +가 있는 항목을 찾으세요.', image: home, highlight: [3, 45, 94, 29] },
      { title: '오른쪽 위 ‘추가’ 누르기', text: '이름이 미리온돈인지 확인하세요. ‘웹 앱으로 열기’가 보이면 켜 두고 ‘추가’를 누르세요.', image: add, highlight: [84, 6, 15, 46] }
    ],
    tip: '‘홈 화면에 추가’가 안 보이나요? 공유 목록 맨 아래 ‘동작 편집’에서 ‘홈 화면에 추가’를 활성화하세요.'
  },
  {
    id: 'android',
    name: '안드로이드 · Chrome',
    icon: EllipsisVertical,
    steps: [
      {
        title: '주소창 오른쪽의 점 세 개 누르기',
        text: '화면 맨 위에서 탭 개수 옆에 있는 세로 점 세 개를 누르세요. 미리온돈의 ‘설치’ 안내가 안 떠도 여기서 시작할 수 있어요.',
        image: more,
        highlight: [76, 10, 20, 72]
      },
      {
        title: '설치 메뉴 찾기',
        text: '‘설치 및 바로가기 만들기’를 눌러 ‘설치’를 선택하세요. 버전에 따라 사진처럼 ‘홈 화면에 추가’ 또는 ‘앱 설치’가 바로 보여요.',
        image: menu,
        highlight: [3, 42, 94, 30]
      },
      {
        title: '확인 창에서 ‘설치’ 누르기',
        text: '앱 이름이 미리온돈인지 확인한 뒤 오른쪽 ‘설치’를 누르세요. ‘바로가기 만들기’와 ‘설치’가 함께 보이면 ‘설치’를 선택하세요.',
        image: install,
        highlight: [62, 17, 32, 68]
      }
    ],
    tip: '이미 설치했다면 ‘앱에서 열기’가 보일 수 있어요. 홈 화면에 아이콘이 없다면 앱 목록에서 미리온돈을 찾아 길게 누른 뒤 홈 화면으로 옮기세요.'
  },
  {
    id: 'desktop',
    name: 'PC · Chrome',
    icon: Monitor,
    steps: [
      {
        title: 'Chrome 메뉴에서 앱 설치 선택하기',
        text: '오른쪽 위 점 세 개를 누르세요. ‘전송, 저장 및 공유’에서 ‘페이지를 앱으로 설치’를 선택하세요. 주소창 옆에 설치 아이콘이 보이면 바로 눌러도 돼요.',
        image: desktop,
        highlight: [60, 54, 38, 25]
      },
      {
        title: '이름을 확인하고 ‘설치’ 누르기',
        text: '설치 창에 미리온돈이 표시되면 ‘설치’를 누르세요. 다음에는 컴퓨터의 앱 목록에서 미리온돈을 검색해 여세요.',
        image: confirm,
        highlight: [50, 21, 43, 68]
      }
    ],
    tip: '설치 메뉴가 보이지 않으면 일반 Chrome 창에서 다시 열어 보세요. 설치하지 않고도 브라우저에서 그대로 쓸 수 있어요.'
  }
];

export const InstallGuide = () => (
  <div className="space-y-8">
    <nav aria-label="기기별 설치 방법" className="flex flex-wrap gap-2">
      {platforms.map(({ id, name }) => (
        <a key={id} href={`#${id}`} className="inline-flex min-h-11 items-center rounded-xl border border-border px-3 text-sm font-semibold text-primary hover:bg-primary-tint">
          {name}
        </a>
      ))}
    </nav>
    <aside id="external" className="scroll-mt-24 space-y-2 rounded-2xl bg-primary-tint/50 p-5">
      <h2 className="font-bold">카카오톡이나 네이버에서 열었나요?</h2>
      <p className="leading-relaxed">
        앱 안에서는 설치 메뉴가 보이지 않을 수 있어요. 아이폰은 Safari, 안드로이드는 Chrome을 직접 열고 주소창에 <strong>miriondon.com</strong>을 입력하세요.
      </p>
    </aside>
    {platforms.map(({ id, name, icon: Icon, steps, tip }) => (
      <section id={id} key={id} className="scroll-mt-24 rounded-2xl border border-border bg-card p-5 sm:p-7">
        <h2 className="flex items-center gap-2 text-xl font-bold">
          <Icon aria-hidden className="size-5 text-positive" />
          {name}
        </h2>
        <p className="mt-3 leading-relaxed">
          <Link href="/" target="_blank" rel="noopener" className="font-bold text-primary underline underline-offset-4">
            미리온돈 첫 화면 열기 ↗
          </Link>
          를 누른 뒤 아래 순서대로 진행하세요.
        </p>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">영문 브라우저 예시예요. 테두리로 표시한 곳을 찾아보세요.</p>
        <ol className="mt-4 divide-y divide-border">
          {steps.map(({ title, text, image, highlight: [left, top, width, height] }, i) => (
            <li key={title} className="grid items-center gap-4 py-6 md:grid-cols-2 md:gap-10">
              <div>
                <h3 className="font-bold">
                  <span className="mr-2 text-positive">{i + 1}.</span>
                  {title}
                </h3>
                <p className="mt-2 leading-relaxed text-muted-foreground">{text}</p>
              </div>
              <div className="relative mx-auto w-full max-w-sm overflow-hidden rounded-xl ring-1 ring-border">
                <Image unoptimized src={image} alt={name + '에서 ' + title + ' 위치'} className="h-auto w-full" />
                <span
                  aria-hidden
                  className="absolute rounded-lg border-[3px] border-expense ring-2 ring-white"
                  style={{ left: left + '%', top: top + '%', width: width + '%', height: height + '%' }}
                />
              </div>
            </li>
          ))}
        </ol>
        <p className="rounded-xl bg-muted p-4 text-sm leading-relaxed">{tip}</p>
      </section>
    ))}
    <p className="text-xs leading-relaxed text-muted-foreground [&_a]:underline">
      화면 출처 · Google <a href="https://web.dev/learn/pwa/installation">web.dev의 Safari 설치 영상</a>과{' '}
      <a href="https://developer.chrome.com/blog/how_chrome_helps_users_install_the_apps_they_value">Chrome for Developers의 설치 예시</a>에서 메뉴 부분을 발췌하고 위치를 표시했어요.{' '}
      <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
    </p>
  </div>
);
