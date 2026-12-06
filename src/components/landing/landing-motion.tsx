"use client";

/**
 * Landing page motion.
 *
 * - GSAP + ScrollTrigger choreograph the page.
 * - Lenis is the ONLY smooth-scroll engine (never add Locomotive/ScrollSmoother
 *   alongside it). It is driven from GSAP's ticker so the two never disagree,
 *   and destroyed on cleanup.
 * - Everything runs inside gsap.matchMedia(): under `prefers-reduced-motion:
 *   reduce` nothing is created, no smooth scroll, no scrubbing, and the page is
 *   simply shown in its final state (the hidden start states in globals.css only
 *   exist under `html.motion-ok`, which this component removes).
 * - Markup hooks are data attributes, so the page itself stays a server component:
 *   data-nav (solid state is set from scroll position, see above), data-hero, data-px / data-pxy / data-scale (hero photo layers),
 *   data-hero-fade, data-split (SplitWords), data-reveal, data-clip, data-clip-img,
 *   data-laptop-section, data-laptop, data-float, data-scroll-to.
 *
 * Transform ownership: each animated element has ONE system controlling a given
 * property (e.g. the hero photo uses three nested layers so scroll parallax,
 * pointer parallax and the intro settle never fight over `transform`).
 */

import { useEffect } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import "lenis/dist/lenis.css";

const q = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  Array.from(root.querySelectorAll<T>(sel));

export function LandingMotion() {
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const root = document.documentElement;

    // The inline script's failsafe is no longer needed: we are running.
    const w = window as unknown as { __motionFailsafe?: number };
    if (w.__motionFailsafe) window.clearTimeout(w.__motionFailsafe);

    // Navigation turns solid once you leave the top. Plain scroll position, not
    // ScrollTrigger (whose range ends at the page bottom and would switch it off
    // there), and independent of motion preferences: legibility is not motion.
    const nav = document.querySelector<HTMLElement>("[data-nav]");
    const setSolid = () => {
      if (nav) nav.dataset.solid = window.scrollY > 60 ? "true" : "false";
    };
    setSolid();
    window.addEventListener("scroll", setSolid, { passive: true });

    const mm = gsap.matchMedia();

    mm.add(
      {
        motion: "(prefers-reduced-motion: no-preference)",
        reduce: "(prefers-reduced-motion: reduce)",
        finePointer: "(pointer: fine)",
      },
      (context) => {
        const { reduce, finePointer } = context.conditions as {
          reduce: boolean;
          finePointer: boolean;
        };

        // Reduced motion: no engine, no scrubbing. Show the final state.
        if (reduce) {
          root.classList.remove("motion-ok");
          return;
        }
        root.classList.add("motion-ok");

        const cleanups: Array<() => void> = [];
        let lenis: Lenis | null = null;

        try {
          // ── Smooth scroll: Lenis, wired into GSAP's ticker ──────────────
          lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
          lenis.on("scroll", ScrollTrigger.update);
          const tick = (time: number) => lenis!.raf(time * 1000);
          gsap.ticker.add(tick);
          gsap.ticker.lagSmoothing(0);
          cleanups.push(() => {
            gsap.ticker.remove(tick);
            lenis?.destroy();
            lenis = null;
          });

          // In-page links glide (they still work as plain anchors without JS).
          const onAnchorClick = (e: Event) => {
            const a = e.currentTarget as HTMLAnchorElement;
            const target = document.querySelector<HTMLElement>(a.getAttribute("href") || "");
            if (!target || !lenis) return;
            e.preventDefault();
            lenis.scrollTo(target, { offset: -64, duration: 1.2 });
            target.setAttribute("tabindex", "-1");
            target.focus({ preventScroll: true });
          };
          q<HTMLAnchorElement>("[data-scroll-to]").forEach((a) => {
            a.addEventListener("click", onAnchorClick);
            cleanups.push(() => a.removeEventListener("click", onAnchorClick));
          });

          // ── Hero intro ───────────────────────────────────────────────────
          // Short on purpose: nav, headline and CTA are readable and usable
          // almost immediately; animation never blocks interaction.
          const hero = q("[data-hero]")[0];
          if (hero) {
            const intro = gsap.timeline({ defaults: { ease: "power3.out" } });
            intro
              .fromTo(
                q("[data-scale]", hero),
                { scale: 1.14 },
                { scale: 1, duration: 2.2, ease: "power2.out" },
                0
              )
              .fromTo(
                q(".sw", hero),
                { yPercent: 115, opacity: 1 },
                { yPercent: 0, duration: 1, stagger: 0.07 },
                0.15
              )
              .fromTo(
                q("[data-hero-fade]", hero),
                { y: 18, opacity: 0 },
                { y: 0, opacity: 1, duration: 0.8, stagger: 0.1 },
                0.75
              );

            // Scroll parallax: the photo drifts slower than the page.
            gsap.to(q("[data-px]", hero), {
              yPercent: 12,
              ease: "none",
              scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true },
            });

            // Pointer parallax: additive, mouse/trackpad only. Resets when the
            // pointer leaves, the window loses focus or the tab is hidden.
            if (finePointer) {
              const layer = q("[data-pxy]", hero)[0];
              if (layer) {
                const xTo = gsap.quickTo(layer, "x", { duration: 1.2, ease: "power3" });
                const yTo = gsap.quickTo(layer, "y", { duration: 1.2, ease: "power3" });
                const onMove = (e: PointerEvent) => {
                  if (e.pointerType !== "mouse") return;
                  xTo((e.clientX / window.innerWidth - 0.5) * -26);
                  yTo((e.clientY / window.innerHeight - 0.5) * -18);
                };
                const reset = () => {
                  xTo(0);
                  yTo(0);
                };
                const onVisibility = () => document.hidden && reset();
                hero.addEventListener("pointermove", onMove);
                hero.addEventListener("pointerleave", reset);
                window.addEventListener("blur", reset);
                document.addEventListener("visibilitychange", onVisibility);
                cleanups.push(() => {
                  hero.removeEventListener("pointermove", onMove);
                  hero.removeEventListener("pointerleave", reset);
                  window.removeEventListener("blur", reset);
                  document.removeEventListener("visibilitychange", onVisibility);
                });
              }
            }
          }

          // ── Word-by-word headings (hero is handled above) ───────────────
          q("[data-split]")
            .filter((el) => !hero || !hero.contains(el))
            .forEach((el) => {
              ScrollTrigger.create({
                trigger: el,
                start: "top 86%",
                once: true,
                onEnter: () =>
                  gsap.fromTo(
                    q(".sw", el),
                    { yPercent: 115, opacity: 1 },
                    { yPercent: 0, duration: 1, ease: "power4.out", stagger: 0.06 }
                  ),
              });
            });

          // ── Generic reveals, staggered when several enter together ──────
          ScrollTrigger.batch(q("[data-reveal]"), {
            start: "top 90%",
            once: true,
            onEnter: (batch) =>
              gsap.fromTo(
                batch,
                { y: 28, opacity: 0 },
                { y: 0, opacity: 1, duration: 0.9, ease: "power3.out", stagger: 0.09, overwrite: true }
              ),
          });

          // ── Story photo: the frame opens, the picture settles ───────────
          q("[data-clip]").forEach((frame) => {
            gsap.fromTo(
              frame,
              { clipPath: "inset(14% 14% 14% 14% round 28px)" },
              {
                clipPath: "inset(0% 0% 0% 0% round 28px)",
                ease: "power2.out",
                scrollTrigger: { trigger: frame, start: "top 88%", end: "top 38%", scrub: 0.6 },
              }
            );
            const img = q("[data-clip-img]", frame)[0];
            if (img) {
              gsap.fromTo(
                img,
                { scale: 1.22 },
                {
                  scale: 1,
                  ease: "none",
                  scrollTrigger: { trigger: frame, start: "top bottom", end: "bottom top", scrub: true },
                }
              );
            }
          });

          // ── Control room: the dashboard docks into place on scroll ──────
          const room = q("[data-laptop-section]")[0];
          if (room) {
            gsap.fromTo(
              q("[data-laptop]", room),
              { y: 90, scale: 0.9 },
              {
                y: 0,
                scale: 1,
                ease: "power2.out",
                scrollTrigger: { trigger: room, start: "top 85%", end: "top 30%", scrub: 0.6 },
              }
            );
            gsap.fromTo(
              q("[data-float]", room),
              { x: -56, opacity: 0 },
              {
                x: 0,
                opacity: 1,
                duration: 1,
                ease: "power3.out",
                scrollTrigger: { trigger: room, start: "top 55%", once: true },
              }
            );
          }

          // Measurements depend on fonts and images; refresh once they settle.
          const refresh = () => ScrollTrigger.refresh();
          window.addEventListener("load", refresh);
          document.fonts?.ready.then(refresh);
          cleanups.push(() => window.removeEventListener("load", refresh));
        } catch (error) {
          // Never leave the page half-hidden if motion setup fails.
          console.error("[landing-motion] setup failed; showing static page:", error);
          root.classList.remove("motion-ok");
        }

        return () => {
          cleanups.forEach((fn) => fn());
          root.classList.remove("motion-ok");
        };
      }
    );

    return () => {
      window.removeEventListener("scroll", setSolid);
      mm.revert();
    };
  }, []);

  return null;
}
