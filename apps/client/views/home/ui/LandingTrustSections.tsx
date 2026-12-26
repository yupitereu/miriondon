import { FaqAccordion } from '@repo/ui-composition';
import { cn } from '@repo/ui-core';
import { Lock, ShieldCheck, Trash2, type LucideIcon } from 'lucide-react';

import { renderLandingNumbers } from './landing-numbers';

const START_STEPS = [
  { number: '01', title: '가계부 이름 · 아이콘', description: '우리집 가계부, 개인 생활비 등 원하는 이름과 아이콘만 골라요.' },
  {
    number: '02',
    title: '가족 정보 등록 · 혼자 시작',
    description: '초대 없이 미참여 가족만 등록해 혼자 가족별 자산을 관리하거나, 시작 후 초대해 함께 쓸 수 있어요.'
  },
  { number: '03', title: '생활비 계좌 1개 등록', description: '주로 쓰는 계좌나 현금 1개만 넣으면 끝! 카드·예산은 시작 후 차근차근 설정해요.' }
];

const SECURITY_ITEMS: { icon: LucideIcon; title: string; description: string }[] = [
  { icon: ShieldCheck, title: '은행·카드 비밀번호 요구 없음', description: '공동인증서나 계좌 스크래핑 없이, 내가 올린 기록만으로 안전하게 관리해요.' },
  {
    icon: Lock,
    title: '금액·거래·계좌까지 개별 암호화',
    description: '이름·이메일뿐 아니라 금액·잔액·예산·사용처·메모·자산/카드명까지 전송 구간과 저장소 모두 가계부별 키(KMS 분리)로 개별 암호화해 보호해요.'
  },
  { icon: Trash2, title: '업로드 파일 보관 최소화', description: 'AI 정리에 사용한 원본 파일은 작업 처리와 확인에 필요한 동안만 사용해요.' }
];

const FAQ_ITEMS = [
  {
    question: '무료 버전에서도 기능 제한이 없나요? 베타 혜택은 무엇인가요?',
    answer:
      '네. 무료 플랜에서도 가계부·예산·지출·수입·카드 실적·자산 관리·플로팅 계산기와 카드 상품 AI 탐색을 횟수 제한 없이 계속 무료로 이용할 수 있고, 미참여 구성원을 등록해 여러 가족의 자산·카드도 혼자 무료로 구분 관리할 수 있어요. 베타 테스트 기간에는 2인 공동 참여와 월 1,500C AI 크레딧이 포함된 플러스 6개월 무료 이용권이 제공되며, 베타 테스터에게는 추후에도 별도 혜택을 제공할 예정이에요.'
  },
  {
    question: '은행이나 카드사를 직접 연동해야 시작할 수 있나요?',
    answer:
      '아니요. 금융 인증서나 계좌 비밀번호 연동 없이, 생활비 계좌 이름과 잔액만 입력해 바로 시작할 수 있어요. 거래 내역은 카드 앱 이용내역·네이버 결제 목록 캡처나 파일·영수증·급여명세서 업로드와 고정 수입·지출 규칙으로 정확하게 관리해요.'
  },
  {
    question: '혼자 써도 되나요? 가족 자산을 함께 관리하려면 꼭 유료 플랜으로 초대해야 하나요?',
    answer:
      '아니요, 초대하지 않고 혼자서도 여러 가족의 자산과 지출을 무료로 관리할 수 있어요. 배우자·자녀·부모님을 ‘미참여 구성원’으로 등록하면 로그인 초대나 유료 플랜 없이도 구성원별 계좌·카드·수입·지출·세무 정보를 구분해 관리할 수 있어요. 가족이 각자 로그인해 함께 입력·열람할 때만 플랜 정원에 맞춰 초대하면 돼요.'
  },
  {
    question: '월 중간에 시작하면 기존 잔액 맞추기가 복잡하지 않나요?',
    answer: '월 중간에도 시작할 수 있어요. 생활비 계좌나 현금의 현재 잔액을 등록해 가계부를 시작한 뒤, 최초 월의 시작 이월금은 결산에서 직접 입력할 수 있어요. 카드와 고정지출은 시작 후 등록하면 돼요.'
  },
  {
    question: '신용카드가 여러 장이고 실적·할부 기준도 제각각인데 관리되나요?',
    answer:
      '네. 카드사별 이용기간·공휴일 반영 출금일과 할부 선결제 방식(균등 분할·기간 단축·당월+마지막 회차 등)을 지원하며, 전월·직전 3·6·12개월·연간 실적까지 한 카드에 여러 조건이 있어도 함께 추적할 수 있어요.'
  },
  {
    question: '외화 계좌나 금·투자 자산도 함께 관리할 수 있나요?',
    answer: '네. 현금·예적금·투자·대출은 물론 외화 계좌·외화 현금·금·은 자산도 기준 환율과 시세로 환산해 순자산 현황에서 한눈에 볼 수 있어요.'
  }
];

export const LandingTrustSections = () => (
  <>
    <section id="how-to-start" className="scroll-mt-16 bg-muted/35 py-20 sm:py-24">
      <div className="mx-auto w-full max-w-5xl space-y-12 px-4 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-2 text-center">
          <p className="text-xs font-bold tracking-wide text-primary">시작 방법</p>
          <h2 className="text-2xl font-extrabold tracking-tight text-foreground break-keep sm:text-3xl">
            <span className="inline-block">처음부터 다</span> <span className="inline-block">입력하지 않아도 괜찮아요</span>
          </h2>
          <p className="mx-auto max-w-xl text-sm text-muted-foreground break-keep">
            {renderLandingNumbers('생활비 계좌 1개만 등록하면 바로 시작하고, 카드·할부·예산은 쓰면서 차근차근 맞출 수 있어요.')}
          </p>
        </div>

        <ol className="relative grid grid-cols-1 md:grid-cols-3 md:gap-6">
          <div aria-hidden="true" className="pointer-events-none absolute top-5 right-16 left-16 hidden border-t border-dashed border-primary/25 md:block" />
          {START_STEPS.map((step, index) => {
            const hasNext = index < START_STEPS.length - 1;

            return (
              <li key={step.number} className={cn('relative flex flex-row items-start gap-3.5 md:flex-col md:items-center md:gap-3 md:text-center', hasNext && 'pb-6 md:pb-0')}>
                {hasNext ? <span aria-hidden="true" className="pointer-events-none absolute top-10 bottom-0 left-5 border-l border-dashed border-primary/25 md:hidden" /> : null}
                <span className="relative z-10 inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-card text-xs font-extrabold text-primary shadow-sm ring-1 ring-inset ring-primary/20 tabular-nums">
                  {renderLandingNumbers(step.number)}
                </span>
                <div className={cn('space-y-1 pt-0.5 md:pt-0', hasNext && 'min-h-[3.75rem] md:min-h-0')}>
                  <h3 className="text-base font-bold text-foreground break-keep">{renderLandingNumbers(step.title)}</h3>
                  <p className="max-w-xs text-xs leading-relaxed text-muted-foreground break-keep sm:text-[13px]">{renderLandingNumbers(step.description)}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>

    <section id="security" className="scroll-mt-16 py-20 sm:py-24">
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
        <div className="overflow-hidden rounded-3xl bg-linear-to-br from-[#2B1926] via-[#3A1E32] to-[#1F2D3D] p-6 text-white shadow-[0_24px_60px_-28px_rgba(43,25,38,0.55)] sm:p-10">
          <div className="max-w-3xl space-y-2">
            <p className="text-xs font-semibold tracking-wide text-white/70">보안 · 개인정보</p>
            <h2 className="text-2xl font-extrabold tracking-[-0.02em] break-keep sm:text-3xl">
              <span className="inline-block">소중한 금융 기록,</span> <span className="inline-block">안심하고 맡기세요</span>
            </h2>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 border-t border-white/15 pt-7 md:grid-cols-3 md:gap-6 md:pt-8">
            {SECURITY_ITEMS.map(({ icon: Icon, title, description }) => (
              <article key={title} className="flex flex-row items-start gap-3.5 md:flex-col md:gap-3">
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white ring-1 ring-inset ring-white/15">
                  <Icon aria-hidden="true" className="size-4.5" />
                </span>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-white break-keep sm:text-base">{title}</h3>
                  <p className="text-xs leading-relaxed text-white/75 break-keep sm:text-[13px]">{description}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>

    <section id="faq" className="scroll-mt-16 pb-20 sm:pb-24">
      <div className="mx-auto w-full max-w-5xl space-y-8 px-4 sm:px-6">
        <div className="space-y-2 text-center">
          <p className="text-xs font-bold tracking-wide text-primary">FAQ</p>
          <h2 className="text-2xl font-extrabold tracking-tight text-foreground break-keep sm:text-3xl">자주 묻는 질문</h2>
        </div>

        <FaqAccordion items={FAQ_ITEMS.map((item) => ({ ...item, answer: renderLandingNumbers(item.answer) }))} />
      </div>
    </section>
  </>
);
