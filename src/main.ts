import './style.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollTrigger, SplitText);

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/* ============================================
   Scroll Progress Bar
   ============================================ */
const scrollProgress = document.getElementById('scrollProgress');

function updateScrollProgress(): void {
  if (!scrollProgress) return;
  const scrollTop = window.scrollY;
  const docHeight = document.documentElement.scrollHeight - window.innerHeight;
  scrollProgress.style.width = `${docHeight > 0 ? (scrollTop / docHeight) * 100 : 0}%`;
}

/* ============================================
   Navigation — active state + sliding indicator
   ============================================ */
const navLinks = document.querySelectorAll<HTMLAnchorElement>('[data-nav]');
const sections = document.querySelectorAll<HTMLElement>('section[id]');
const navIndicator = document.getElementById('navIndicator');
const navLinksWrap = document.querySelector<HTMLElement>('.nav__links');
let activeNavLink: HTMLElement | null = null;

function moveIndicator(link: HTMLElement | null): void {
  if (!navIndicator || !navLinksWrap || !link) {
    navIndicator?.classList.remove('is-visible');
    return;
  }
  const wrapRect = navLinksWrap.getBoundingClientRect();
  const linkRect = link.getBoundingClientRect();
  navIndicator.style.width = `${linkRect.width}px`;
  navIndicator.style.transform = `translateX(${linkRect.left - wrapRect.left}px)`;
  navIndicator.classList.add('is-visible');
}

function updateActiveNav(): void {
  const scrollY = window.scrollY + 160;
  let currentSection = '';

  sections.forEach((section) => {
    if (scrollY >= section.offsetTop && scrollY < section.offsetTop + section.offsetHeight) {
      currentSection = section.id;
    }
  });

  activeNavLink = null;
  navLinks.forEach((link) => {
    const isActive = link.getAttribute('href') === `#${currentSection}`;
    link.classList.toggle('nav__link--active', isActive);
    if (isActive) activeNavLink = link;
  });

  if (!navLinksWrap?.matches(':hover')) moveIndicator(activeNavLink);
}

navLinks.forEach((link) => {
  link.addEventListener('mouseenter', () => moveIndicator(link));
});
navLinksWrap?.addEventListener('mouseleave', () => moveIndicator(activeNavLink));

let ticking = false;
window.addEventListener(
  'scroll',
  () => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(() => {
      updateScrollProgress();
      updateActiveNav();
      ticking = false;
    });
  },
  { passive: true }
);

let resizeTimer = 0;
window.addEventListener('resize', () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => moveIndicator(activeNavLink), 150);
});

updateScrollProgress();
updateActiveNav();
window.addEventListener('load', () => moveIndicator(activeNavLink));

/* ============================================
   Pointer spotlight
   ============================================ */
function initSpotlight(): void {
  const spot = document.createElement('div');
  spot.className = 'spotlight';
  spot.setAttribute('aria-hidden', 'true');
  document.body.appendChild(spot);

  gsap.set(spot, { xPercent: -50, yPercent: -50 });
  const moveX = gsap.quickTo(spot, 'x', { duration: 0.9, ease: 'power3.out' });
  const moveY = gsap.quickTo(spot, 'y', { duration: 0.9, ease: 'power3.out' });

  window.addEventListener(
    'pointermove',
    (event) => {
      moveX(event.clientX);
      moveY(event.clientY);
    },
    { passive: true }
  );
}

/* ============================================
   Magnetic elements
   ============================================ */
function makeMagnetic(el: HTMLElement, strength: number): void {
  const moveX = gsap.quickTo(el, 'x', { duration: 0.5, ease: 'power3.out' });
  const moveY = gsap.quickTo(el, 'y', { duration: 0.5, ease: 'power3.out' });

  el.addEventListener('mousemove', (event) => {
    const rect = el.getBoundingClientRect();
    moveX((event.clientX - (rect.left + rect.width / 2)) * strength);
    moveY((event.clientY - (rect.top + rect.height / 2)) * strength);
  });

  el.addEventListener('mouseleave', () => {
    moveX(0);
    moveY(0);
  });
}

/* ============================================
   Typewriter
   ============================================ */
function typewriter(el: HTMLElement, text: string): Promise<void> {
  return new Promise((resolve) => {
    el.textContent = '';
    const typed = document.createElement('span');
    const caret = document.createElement('span');
    caret.className = 'type-caret';
    caret.setAttribute('aria-hidden', 'true');
    el.append(typed, caret);

    let i = 0;
    const tick = (): void => {
      typed.textContent = text.slice(0, i);
      i += 1;
      if (i <= text.length) {
        window.setTimeout(tick, 38 + Math.random() * 52);
      } else {
        resolve();
      }
    };
    tick();
  });
}

/* ============================================
   Hero intro
   ============================================ */
async function initHeroIntro(): Promise<void> {
  const label = document.querySelector<HTMLElement>('.hero__label');
  const title = document.querySelector<HTMLElement>('.hero__title');
  const description = document.querySelector<HTMLElement>('.hero__description');
  const actions = document.querySelector<HTMLElement>('.hero__actions');

  if (reduceMotion) {
    [label, title, description, actions].forEach((el) => el && gsap.set(el, { opacity: 1, y: 0 }));
    return;
  }

  await document.fonts.ready;

  const timeline = gsap.timeline({ delay: 0.15, defaults: { ease: 'power3.out' } });

  if (label) {
    gsap.set(label, { opacity: 1 });
    const text = label.dataset.text ?? label.textContent ?? '';
    timeline.add(() => {
      void typewriter(label, text);
    }, 0);
  }

  if (title) {
    const split = new SplitText(title, { type: 'lines,words', mask: 'lines', linesClass: 'hero-line' });
    gsap.set(title, { opacity: 1 });
    gsap.set(split.words, { yPercent: 118, opacity: 0 });
    timeline.to(split.words, { yPercent: 0, opacity: 1, duration: 1.05, stagger: 0.045 }, 0.4);
  }

  if (description) {
    gsap.set(description, { y: 24 });
    timeline.to(description, { opacity: 1, y: 0, duration: 0.9 }, 0.65);
  }

  if (actions) {
    gsap.set(actions, { y: 20 });
    timeline.to(actions, { opacity: 1, y: 0, duration: 0.9 }, 0.8);
  }
}

/* ============================================
   Scroll reveals
   ============================================ */
function initReveals(): void {
  const reveals = gsap.utils.toArray<HTMLElement>('.reveal');

  if (reduceMotion) {
    gsap.set(reveals, { opacity: 1, y: 0 });
    return;
  }

  reveals.forEach((el) => {
    gsap.set(el, { y: 30, opacity: 0 });
    ScrollTrigger.create({
      trigger: el,
      start: 'top 88%',
      once: true,
      onEnter: () => gsap.to(el, { y: 0, opacity: 1, duration: 0.9, ease: 'power3.out' }),
    });
  });

  gsap.utils.toArray<HTMLElement>('.section__header').forEach((header) => {
    ScrollTrigger.create({
      trigger: header,
      start: 'top 86%',
      once: true,
      onEnter: () => header.classList.add('is-revealed'),
    });
  });

  gsap.utils.toArray<HTMLElement>('.project').forEach((project) => {
    const tags = project.querySelectorAll<HTMLElement>('.project__tech-tag');
    const diagram = project.querySelector<HTMLElement>('.project__diagram');

    gsap.set(tags, { opacity: 0, y: 10 });
    if (diagram) gsap.set(diagram, { opacity: 0, y: 26 });

    ScrollTrigger.create({
      trigger: project,
      start: 'top 82%',
      once: true,
      onEnter: () => {
        gsap.to(tags, { opacity: 1, y: 0, duration: 0.5, stagger: 0.055, ease: 'power2.out', delay: 0.2 });
        if (diagram) gsap.to(diagram, { opacity: 1, y: 0, duration: 1, ease: 'power3.out' });
      },
    });
  });

  gsap.utils.toArray<HTMLElement>('.notes__item').forEach((item, index) => {
    gsap.set(item, { opacity: 0, x: -18 });
    ScrollTrigger.create({
      trigger: item,
      start: 'top 93%',
      once: true,
      onEnter: () =>
        gsap.to(item, { opacity: 1, x: 0, duration: 0.6, ease: 'power2.out', delay: (index % 7) * 0.05 }),
    });
  });
}

/* ============================================
   Parallax
   ============================================ */
function initParallax(): void {
  if (reduceMotion) return;

  const content = document.querySelector<HTMLElement>('.hero__content');
  if (content) {
    gsap.to(content, {
      yPercent: 14,
      opacity: 0.35,
      ease: 'none',
      scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
    });
  }

  gsap.to('.aurora', {
    opacity: 0.2,
    ease: 'none',
    scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
  });
}

/* ============================================
   Boot
   ============================================ */
if (finePointer && !reduceMotion) {
  initSpotlight();
  gsap.utils.toArray<HTMLElement>('.btn, .project__link').forEach((el) => makeMagnetic(el, 0.28));
}

void initHeroIntro();
initReveals();
initParallax();
