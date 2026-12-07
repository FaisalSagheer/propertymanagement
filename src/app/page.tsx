import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import buildingsIcon from "@iconify-icons/solar/buildings-2-bold";
import walletIcon from "@iconify-icons/solar/wallet-money-bold";
import wrenchIcon from "@iconify-icons/solar/wrench-bold";
import graphIcon from "@iconify-icons/solar/graph-up-bold";
import arrowIcon from "@iconify-icons/solar/arrow-right-linear";
import checkIcon from "@iconify-icons/solar/check-circle-bold";
import documentIcon from "@iconify-icons/solar/document-text-bold";
import starIcon from "@iconify-icons/solar/star-bold";

import { MANAGER_PLANS } from "@/lib/billing/plans";
import { LandingMotion } from "@/components/landing/landing-motion";
import { SolarIcon } from "@/components/landing/solar-icon";
import { SplitWords } from "@/components/landing/split-words";

/**
 * Public landing page.
 *
 * ART DIRECTION
 *  - Thesis: a calm control room above the city. The skyline settles, headline
 *    words rise through masks, the dashboard "docks" into place as you scroll.
 *  - Type: Inter, set large and tight. Colour: ink + the app's teal (#188182).
 *  - Sections: hero, story, capabilities, control room, pricing, closing call to
 *    action. Deliberately NO footer (owner's decision), logo wall or testimonials
 *    (no honest proof exists yet; see TESTIMONIALS).
 *  - Motion: GSAP + ScrollTrigger, Lenis as the single smooth-scroll engine, see
 *    components/landing/landing-motion.tsx. Three.js was considered and declined:
 *    this page's story is clarity, and a shader would only be ornament.
 *
 * ASSET PROVENANCE
 *  - /images/herolanding.webp : skyline photograph supplied with the project
 *    (compressed from herolanding.png). Original source/licence not recorded in
 *    the repo: confirm it is yours to use.
 *  - /images/dashboard-laptop.webp : laptop mock-up composited from the project's
 *    own dashboard screenshots.
 *  - /images/logo-light.png : the product logo.
 *  - Icons: Solar by 480 Design (CC BY 4.0) via Iconify, credited at the end of
 *    the page. No illustrations are drawn in code; no avatars are used.
 *
 * COPY RULES
 *  - Claims are limited to what the product does today. Pricing is read from
 *    MANAGER_PLANS so it can never drift from /pricing.
 *
 * Signed-in visitors skip this page. The check only looks for the Auth.js cookie
 * (no database call), so the page still renders when the database is down;
 * /dashboard does the real validation.
 */

export const metadata: Metadata = {
  title: "PropertyPro - Property management software",
  description:
    "Leases, rent, repairs and paperwork for landlords and property managers, in one calm place. Start free.",
};

const BRAND = "PropertyPro";

const SESSION_COOKIES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
];

/**
 * No customer quotes exist yet, so none are shown. Add real ones here and the
 * section appears. Any avatar must be a real, licensed photograph (never
 * initials or an illustration), so this component shows names only for now.
 */
const TESTIMONIALS: { quote: string; name: string; rating?: number }[] = [];

const CAPABILITIES = [
  {
    icon: buildingsIcon,
    title: "Portfolio at a glance",
    body: "Properties, units, tenants and documents in one searchable system, so nothing lives in a spreadsheet or someone's inbox.",
  },
  {
    icon: walletIcon,
    title: "Rent that chases itself",
    body: "Invoices, late-fee rules and payment tracking run on schedule. You review the exceptions, not the whole month.",
  },
  {
    icon: wrenchIcon,
    title: "Repairs with a paper trail",
    body: "Tenants report a problem, you assign it, and every step to completion is recorded, emergencies included.",
  },
  {
    icon: graphIcon,
    title: "Numbers you can act on",
    body: "Occupancy, revenue and arrears update as the records change, so you decide from today's picture.",
  },
];

// A visible, high-contrast focus ring for every interactive element.
const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#5eead4]";

const primaryBtn = `group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#188182] px-7 text-[15px] font-medium text-white transition-colors hover:bg-[#1a9a9b] active:bg-[#136b6c] ${focus}`;
const ghostBtn = `group inline-flex h-12 items-center justify-center gap-2 rounded-full border border-white/30 px-7 text-[15px] font-medium text-white transition-colors hover:border-white/70 hover:bg-white/10 ${focus}`;

export default async function LandingPage() {
  const jar = await cookies();
  if (SESSION_COOKIES.some((name) => jar.has(name))) {
    redirect("/dashboard");
  }

  return (
    <>
      {/* Runs before the page paints. Adds `motion-ok` (the hidden start states
          in globals.css) only when motion is allowed; if the animation code never
          starts, a failsafe removes it so nothing stays hidden. */}
      <script
        dangerouslySetInnerHTML={{
          __html:
            "(function(){try{var d=document.documentElement;if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;d.classList.add('motion-ok');window.__motionFailsafe=setTimeout(function(){d.classList.remove('motion-ok')},5000)}catch(e){}})();",
        }}
      />

      <a
        href="#main"
        className="sr-only z-[60] rounded-full bg-white px-5 py-3 text-sm font-medium text-slate-900 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>

      {/* ── Navigation ─────────────────────────────────────────────────── */}
      {/* Not fixed: it sits over the top of the hero and scrolls away with the page. */}
      <header className="absolute inset-x-0 top-0 z-50">
        <nav
          aria-label="Main"
          className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8"
        >
          <Link href="/" aria-label={`${BRAND} home`} className={focus}>
            <Image
              src="/images/logo-light.png"
              alt={BRAND}
              width={228}
              height={42}
              priority
              className="h-7 w-auto sm:h-8"
            />
          </Link>
          <div className="flex items-center gap-0.5 whitespace-nowrap text-[13px] text-white sm:gap-2 sm:text-sm">
            <a
              href="#capabilities"
              data-scroll-to
              className={`hidden rounded-full px-4 py-2 text-white/80 transition-colors hover:text-white md:inline-block ${focus}`}
            >
              What it does
            </a>
            <a
              href="#pricing"
              data-scroll-to
              className={`hidden rounded-full px-4 py-2 text-white/80 transition-colors hover:text-white md:inline-block ${focus}`}
            >
              Pricing
            </a>
            <Link
              href="/auth/signin"
              className={`rounded-full px-2.5 py-2 text-white/90 transition-colors hover:text-white sm:px-4 ${focus}`}
            >
              Log in
            </Link>
            <Link
              href="/auth/signup"
              className={`ml-1 inline-flex h-9 items-center rounded-full bg-white px-4 font-medium sm:h-10 sm:px-5 text-slate-900 transition-colors hover:bg-teal-100 ${focus}`}
            >
              Start free
            </Link>
          </div>
        </nav>
      </header>

      <main id="main" className="bg-white text-neutral-900">
        {/* ── Hero ─────────────────────────────────────────────────────── */}
        <section
          data-hero
          className="relative isolate min-h-[100svh] overflow-hidden bg-slate-900 text-white"
        >
          {/* Three nested layers, so scroll parallax, pointer parallax and the
              intro settle each control a different transform. */}
          <div
            aria-hidden="true"
            data-px
            className="absolute -inset-x-6 -top-[8%] -z-20 h-[118%]"
          >
            <div data-pxy className="absolute inset-0">
              <div data-scale className="absolute inset-0">
                <Image
                  src="/images/herolanding.webp"
                  alt=""
                  fill
                  priority
                  sizes="100vw"
                  className="object-cover object-[50%_40%]"
                />
              </div>
            </div>
          </div>
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-gradient-to-t from-slate-950 via-slate-950/55 to-slate-950/50"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-gradient-to-r from-slate-950/70 via-transparent to-transparent"
          />

          <div className="mx-auto flex min-h-[100svh] max-w-7xl flex-col justify-end px-5 pb-16 pt-32 sm:px-8 sm:pb-24">
            <p
              data-hero-fade
              className="mb-6 text-xs font-medium uppercase tracking-[0.22em] text-teal-200"
            >
              Property management software
            </p>
            <SplitWords
              as="h1"
              segments={["Run every rental from one", { text: "calm place.", className: "text-teal-300" }]}
              className="max-w-5xl text-[clamp(2.75rem,8.6vw,7.5rem)] font-semibold leading-[0.93] tracking-[-0.045em]"
            />
            <p
              data-hero-fade
              className="mt-8 max-w-xl text-lg leading-relaxed text-white/80 sm:text-xl"
            >
              Leases, rent, repairs and paperwork for landlords and property
              managers, tracked and reminded so you can stop chasing.
            </p>
            <div data-hero-fade className="mt-10 flex flex-wrap gap-3">
              <Link href="/auth/signup" className={primaryBtn}>
                Start for free
                <SolarIcon
                  icon={arrowIcon}
                  size={18}
                  className="transition-transform group-hover:translate-x-1"
                />
              </Link>
              <a href="#demo" data-scroll-to className={ghostBtn}>
                See it in action
              </a>
            </div>
          </div>
        </section>

        {/* ── Story ────────────────────────────────────────────────────── */}
        <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-24 sm:px-8 md:grid-cols-12 md:py-36">
          <div
            data-clip
            className="relative aspect-[4/5] w-full overflow-hidden rounded-[28px] bg-slate-300 md:col-span-5"
          >
            <div data-clip-img className="absolute inset-0">
              <Image
                src="/images/herolanding.webp"
                alt="Residential towers rising above a green neighbourhood"
                fill
                sizes="(min-width: 768px) 40vw, 92vw"
                className="object-cover object-[22%_50%]"
              />
            </div>
          </div>
          <div className="md:col-span-6 md:col-start-7">
            <p
              data-reveal
              className="mb-5 text-xs font-medium uppercase tracking-[0.22em] text-[#188182]"
            >
              Why it exists
            </p>
            <SplitWords
              segments={["Less chasing.", { text: "More overview.", className: "text-[#188182]" }]}
              className="text-[clamp(2.2rem,5vw,4.25rem)] font-semibold leading-[1] tracking-[-0.035em]"
            />
            <p data-reveal className="mt-8 max-w-xl text-lg leading-relaxed text-neutral-600">
              Renting out property is a lot of small promises: a lease to sign,
              a payment to reconcile, a boiler to fix, a certificate to renew.
              PropertyPro keeps each one on record, reminds the right person,
              and shows you what is still open.
            </p>
            <ul data-reveal className="mt-8 space-y-3 text-[17px] text-neutral-800">
              {[
                "Leases with built-in e-signatures",
                "Rent invoices and card payments in one place",
                "Maintenance and compliance reminders",
              ].map((t) => (
                <li key={t} className="flex items-center gap-3">
                  <SolarIcon icon={checkIcon} size={22} className="shrink-0 text-[#188182]" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Capabilities ─────────────────────────────────────────────── */}
        <section id="capabilities" className="bg-slate-950 py-24 text-white md:py-36">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <p
              data-reveal
              className="mb-5 text-xs font-medium uppercase tracking-[0.22em] text-teal-300"
            >
              What it does
            </p>
            <SplitWords
              segments={["Four jobs it takes off", { text: "your plate.", className: "text-teal-300" }]}
              className="max-w-4xl text-[clamp(2.2rem,5.4vw,4.75rem)] font-semibold leading-[1] tracking-[-0.04em]"
            />
            <div className="mt-16 grid gap-px overflow-hidden rounded-3xl bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
              {CAPABILITIES.map(({ icon, title, body }) => (
                <article
                  key={title}
                  data-reveal
                  tabIndex={0}
                  className={`group bg-slate-950 p-8 transition-colors duration-300 hover:bg-[#0e2a2b] focus-visible:bg-[#0e2a2b] ${focus} focus-visible:outline-offset-[-4px]`}
                >
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-[#188182]/20 text-teal-300 transition-colors duration-300 group-hover:bg-[#188182] group-hover:text-white">
                    <SolarIcon icon={icon} size={26} />
                  </span>
                  <h3 className="mt-14 text-xl font-semibold tracking-tight">{title}</h3>
                  <p className="mt-3 leading-relaxed text-white/65">{body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ── Control room ─────────────────────────────────────────────── */}
        <section id="control-room" data-laptop-section className="overflow-x-clip">
          <div
            className="pt-20"
            style={{
              // The laptop image is white above and #188182 below; this wrapper
              // carries both colours edge to edge so there is no seam.
              background: "linear-gradient(to bottom, #fff 40.1%, #188182 40.1%)",
            }}
          >
            <div className="relative mx-auto max-w-[1600px] [container-type:inline-size]">
              <div data-laptop className="will-change-transform">
                <Image
                  src="/images/dashboard-laptop.webp"
                  alt={`The ${BRAND} dashboard on a laptop, showing properties, occupancy, revenue and payment status`}
                  width={1517}
                  height={835}
                  sizes="(min-width: 1600px) 1600px, 100vw"
                  className="h-auto w-full"
                />
              </div>
              {/* Floating stat card, sized in container units so it scales with the image. */}
              <div
                aria-hidden="true"
                data-float
                className="absolute left-[7%] top-[34.6%] hidden w-[15.2%] rounded-[0.7cqw] bg-white p-[1.3cqw] shadow-xl lg:block"
              >
                {[
                  { label: "Total Properties", value: "2", note: "All property listings", Icon: buildingsIcon },
                  { label: "Total Rent Value", value: "N/A", note: "Combined monthly potential", Icon: graphIcon },
                ].map(({ label, value, note, Icon }, i) => (
                  <div key={label} className={i === 0 ? "pb-[1.2cqw]" : "pt-[0.4cqw]"}>
                    <div className="flex items-center justify-between text-[0.8cqw] text-neutral-700">
                      {label}
                      <span className="flex size-[1.7cqw] items-center justify-center rounded-[0.4cqw] bg-teal-50 text-[#188182]">
                        <SolarIcon icon={Icon} size={14} className="size-[1cqw]" />
                      </span>
                    </div>
                    <div className="mt-[0.5cqw] text-[1.3cqw] font-semibold leading-none text-neutral-900">
                      {value}
                    </div>
                    <div className="mt-[0.4cqw] text-[0.6cqw] text-neutral-400">{note}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="bg-[#188182] text-white">
            <div className="mx-auto grid max-w-7xl gap-8 px-5 pb-24 pt-8 sm:px-8 md:grid-cols-12 md:items-end">
              <div className="md:col-span-7">
                <p data-reveal className="mb-4 text-xs font-medium uppercase tracking-[0.22em] text-teal-100">
                  The control room
                </p>
                <SplitWords
                  segments={["Everything that needs you, on one screen."]}
                  className="text-[clamp(2rem,4.6vw,3.9rem)] font-semibold leading-[1] tracking-[-0.035em]"
                />
              </div>
              <p data-reveal className="max-w-md text-lg leading-relaxed text-white/90 md:col-span-4 md:col-start-9">
                Live metrics, payment status, repair requests and lease dates
                appear the moment you sign in. Nothing to export, nothing to
                reconcile first.
              </p>
            </div>
          </div>
        </section>

        {/* ── Testimonials: only when real quotes exist ─────────────────── */}
        {TESTIMONIALS.length > 0 && (
          <section className="bg-[#1f1f1f] py-24 text-white">
            <div className="mx-auto max-w-7xl px-5 sm:px-8">
              <SplitWords
                segments={["What our clients", { text: "say", className: "text-[#5eead4]" }]}
                className="text-4xl font-semibold tracking-tight"
              />
              <div className="mt-10 grid gap-4 md:grid-cols-3">
                {TESTIMONIALS.map((t) => (
                  <figure key={t.name} data-reveal className="border border-white/10 bg-white/[0.03] p-7">
                    <div
                      className="flex gap-1 text-amber-400"
                      role="img"
                      aria-label={`${t.rating ?? 5} out of 5 stars`}
                    >
                      {Array.from({ length: t.rating ?? 5 }).map((_, n) => (
                        <SolarIcon key={n} icon={starIcon} size={16} />
                      ))}
                    </div>
                    <blockquote className="mt-4 text-sm leading-relaxed text-neutral-300">
                      {t.quote}
                    </blockquote>
                    <figcaption className="mt-6 text-sm font-medium">{t.name}</figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ── Demo video: the real free-plan sign-up flow ───────────────── */}
        <section id="demo" className="bg-white py-24 md:py-36">
          <div className="mx-auto max-w-5xl px-5 sm:px-8">
            <p
              data-reveal
              className="mb-5 text-center text-xs font-medium uppercase tracking-[0.22em] text-[#188182]"
            >
              Demo
            </p>
            <SplitWords
              segments={["From free plan to", { text: "first property.", className: "text-[#188182]" }]}
              className="text-center text-[clamp(2.2rem,5vw,4.25rem)] font-semibold leading-[1] tracking-[-0.035em]"
            />
            <p data-reveal className="mx-auto mt-6 max-w-xl text-center text-lg leading-relaxed text-neutral-600">
              Twenty seconds: pick the free plan, create your account and land
              on your dashboard. No card needed.
            </p>
            <div
              data-reveal
              className="mt-12 overflow-hidden rounded-3xl border border-neutral-200 bg-neutral-950 shadow-2xl"
            >
              <video
                className="aspect-video w-full"
                controls
                playsInline
                muted
                preload="none"
                poster="/videos/demo-free-plan-poster.webp"
                aria-label={`Demo: choosing the free plan and creating a ${BRAND} account`}
              >
                <source src="/videos/demo-free-plan.mp4" type="video/mp4" />
                Your browser can't play this video.{" "}
                <a href="/videos/demo-free-plan.mp4">Download it instead</a>.
              </video>
            </div>
            <div className="mt-10 flex justify-center">
              <Link
                href="/auth/signup?plan=free"
                className={`inline-flex h-14 items-center justify-center rounded-full bg-[#188182] px-9 text-[15px] font-medium text-white transition-colors hover:bg-[#136b6c] ${focus}`}
              >
                Start for free
              </Link>
            </div>
          </div>
        </section>

        {/* ── Pricing ──────────────────────────────────────────────────── */}
        <section id="pricing" className="bg-[#f7f7f4] py-24 md:py-36">
          <div className="mx-auto max-w-5xl px-5 sm:px-8">
            <p
              data-reveal
              className="mb-5 text-center text-xs font-medium uppercase tracking-[0.22em] text-[#188182]"
            >
              Pricing
            </p>
            <SplitWords
              segments={["Start free.", { text: "Grow when you do.", className: "text-[#188182]" }]}
              className="text-center text-[clamp(2.2rem,5vw,4.25rem)] font-semibold leading-[1] tracking-[-0.035em]"
            />
            <div className="mt-16 grid items-start gap-6 md:grid-cols-2">
              {MANAGER_PLANS.map((plan) => (
                <div
                  key={plan.id}
                  data-reveal
                  className={`bg-white ${plan.popular ? "shadow-[0_20px_60px_-24px_rgba(24,129,130,0.45)]" : ""}`}
                >
                  {plan.popular && (
                    <div className="bg-[#188182] px-7 py-4 text-base text-white">Most popular</div>
                  )}
                  <div className="p-7 sm:p-9">
                    <h3 className="text-lg font-semibold">{plan.name}</h3>
                    <p className="mt-5 flex items-baseline gap-1">
                      <span className="text-xl font-semibold">£</span>
                      <span className="text-6xl font-semibold tracking-[-0.04em]">
                        {plan.monthlyPrice ?? "POA"}
                      </span>
                      {plan.monthlyPrice ? (
                        <span className="ml-1 text-sm text-neutral-500">/month</span>
                      ) : null}
                    </p>
                    <p className="mt-3 text-sm text-neutral-500">{plan.description}</p>
                    <ul className="mt-7 space-y-3 text-[15px] text-neutral-700">
                      {plan.features.map((f) => (
                        <li key={f} className="flex items-start gap-3">
                          <SolarIcon icon={checkIcon} size={20} className="mt-0.5 shrink-0 text-[#188182]" />
                          {f}
                        </li>
                      ))}
                    </ul>
                    <Link
                      href={`/auth/signup?plan=${plan.id}`}
                      className={
                        plan.popular
                          ? `mt-9 flex h-14 w-full items-center justify-center rounded-full bg-[#188182] text-[15px] font-medium text-white transition-colors hover:bg-[#136b6c] ${focus}`
                          : `mt-9 flex h-14 w-full items-center justify-center rounded-full border border-[#188182] text-[15px] font-medium text-[#188182] transition-colors hover:bg-[#188182]/5 ${focus}`
                      }
                    >
                      {plan.popular ? "Get started" : "Start for free"}
                    </Link>
                  </div>
                </div>
              ))}
            </div>
            <p data-reveal className="mt-10 text-center text-sm text-neutral-500">
              <Link href="/pricing" className={`underline underline-offset-4 ${focus}`}>
                Compare all plans
              </Link>
            </p>
          </div>
        </section>

        {/* ── Closing call to action ───────────────────────────────────── */}
        <section className="relative isolate overflow-hidden bg-slate-950 py-28 text-white md:py-44">
          <div className="mx-auto max-w-5xl px-5 text-center sm:px-8">
            <SplitWords
              segments={["Start with one property.", { text: "It's free.", className: "text-teal-300" }]}
              className="text-[clamp(2.4rem,7vw,6rem)] font-semibold leading-[0.97] tracking-[-0.045em]"
            />
            <p data-reveal className="mx-auto mt-8 max-w-lg text-lg text-white/70">
              Add your first rental, invite a tenant and see your own dashboard.
              Upgrade only when your portfolio outgrows the free plan.
            </p>
            <div data-reveal className="mt-10 flex flex-wrap justify-center gap-3">
              <Link href="/auth/signup" className={primaryBtn}>
                Start for free
                <SolarIcon
                  icon={arrowIcon}
                  size={18}
                  className="transition-transform group-hover:translate-x-1"
                />
              </Link>
              <Link href="/auth/signin" className={ghostBtn}>
                Log in
              </Link>
            </div>
            <p data-reveal className="mx-auto mt-24 flex max-w-md items-center justify-center gap-2 text-xs text-white/40">
              <SolarIcon icon={documentIcon} size={14} />
              Icons by Solar (480 Design), licensed CC BY 4.0
            </p>
          </div>
        </section>
      </main>

      <LandingMotion />
    </>
  );
}
