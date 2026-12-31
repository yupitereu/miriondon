export const LandingHero = () => (
  <section className="bg-white dark:bg-background">
    <div className="mx-auto grid w-[min(1120px,90%)] items-center gap-y-12 py-12 lg:grid-cols-2 lg:gap-x-[3%]">
      <div className="mx-auto w-full max-w-2xl break-keep">
        <span className="mb-4 block font-bold text-positive">혼자서도, 둘이서도 쓰는 가계부 미리온돈</span>
        <h1 className="text-[clamp(2.4rem,5vw,4rem)] font-extrabold leading-[1.25] tracking-[-0.052em]">
          나갈 돈 미리 뺀,
          <br />
          <em className="bg-[linear-gradient(transparent_78%,hsl(var(--warning)/0.25)_78%)] text-primary not-italic dark:bg-none">온전한 내 돈</em>
        </h1>
        <p className="mt-5 text-balance max-w-[390px] text-xl font-semibold leading-[1.65] tracking-tight sm:text-[23px]">
          통장엔 100만 원이 있는데, <span className="inline-block">이번 달에</span> 얼마까지 써도 될까요?
        </p>
        <p className="mt-5 text-balance max-w-[460px] text-[17px] leading-[1.65] text-foreground/80 dark:text-foreground/85">
          미리온돈은 카드로 이미 쓴 돈과 앞으로 나갈 고정비를 계산해요. 생활비로 남은 돈과 카드값 낼 통장에 더 옮겨 둘 돈을 따로 보여드려요.
        </p>
        <a className="mt-3 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:underline" href="#pricing">
          혼자 쓰는 돈 관리 기능은 계속 무료예요 <span aria-hidden="true">↓</span>
        </a>
      </div>
      <div className="mx-auto w-full max-w-2xl rounded-[30px] border border-border bg-card p-6 tracking-tight shadow-xl shadow-primary/10 tabular-nums sm:p-9 lg:rotate-1">
        <div className="flex items-center justify-between">
          <b className="text-lg">이번 달 생활비 통장</b>
          <span className="rounded-full bg-primary-tint px-3 py-1 text-sm font-semibold text-primary">예시</span>
        </div>
        <div className="mt-2 text-[clamp(2rem,4vw,3rem)] font-extrabold">1,000,000원</div>
        <div aria-hidden="true" className="my-6 grid h-4 grid-cols-[2fr_1fr_2fr] gap-1 overflow-hidden rounded-full">
          <i className="bg-primary" />
          <i className="bg-warning/65" />
          <i className="bg-positive/75" />
        </div>
        <div className="flex flex-wrap justify-between gap-2 border-b border-border py-4">
          <span>월말에 빠질 월세</span>
          <strong>− 400,000원</strong>
        </div>
        <div className="flex flex-wrap justify-between gap-2 py-4">
          <span>카드로 이미 쓴 돈</span>
          <strong>− 200,000원</strong>
        </div>
        <div className="mt-3 rounded-2xl bg-positive-tint/35 p-5 text-positive dark:bg-positive-tint/60">
          <span>이번 달에 더 써도 되는 돈</span>
          <strong className="block text-4xl leading-snug">400,000원</strong>
        </div>
        <small className="mt-4 block text-balance text-sm text-muted-foreground">월세와 카드값을 아직 따로 빼두지 않은 경우예요.</small>
      </div>
    </div>
  </section>
);
