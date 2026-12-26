import './style.css';
import { initAsciiWaves } from './ascii-waves';
import { initAsciiContact } from './ascii-contact';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const hero = document.querySelector<HTMLElement>('#hero');
const heroAscii = document.querySelector<HTMLElement>('#hero-ascii');

if (hero && heroAscii) {
  initAsciiWaves(heroAscii, hero, reduceMotion);
}

const contact = document.querySelector<HTMLElement>('#contact');
const contactAscii = document.querySelector<HTMLElement>('#contact-ascii');

if (contact && contactAscii) {
  initAsciiContact(contactAscii, contact, reduceMotion);
}

const navLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-nav]'));
const sections = navLinks
  .map((link) => {
    const id = link.getAttribute('href')?.replace('#', '');
    const section = id ? document.getElementById(id) : null;
    return section ? { link, section } : null;
  })
  .filter((pair): pair is { link: HTMLAnchorElement; section: HTMLElement } => pair !== null);

if ('IntersectionObserver' in window && sections.length > 0) {
  const visible = new Map<string, number>();

  const navObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        visible.set(entry.target.id, entry.intersectionRatio);
      });

      let activeId = '';
      let best = 0;
      visible.forEach((ratio, id) => {
        if (ratio > best) {
          best = ratio;
          activeId = id;
        }
      });

      navLinks.forEach((link) => {
        link.classList.toggle('is-active', link.getAttribute('href') === `#${activeId}`);
      });
    },
    { threshold: [0, 0.15, 0.35, 0.6, 0.85, 1], rootMargin: '-15% 0px -45% 0px' }
  );

  sections.forEach(({ section }) => navObserver.observe(section));
}

function initCodeCopy(): void {
  const blocks = document.querySelectorAll<HTMLPreElement>('.prose pre');
  if (blocks.length === 0) return;

  blocks.forEach((pre) => {
    if (pre.parentElement?.classList.contains('code')) return;

    const wrap = document.createElement('div');
    wrap.className = 'code';
    pre.replaceWith(wrap);
    wrap.appendChild(pre);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'code__copy';
    button.textContent = 'Copy';
    button.setAttribute('aria-label', 'Copy code to clipboard');

    let timer = 0;

    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(pre.innerText);
        button.textContent = 'Copied';
        button.classList.add('is-copied');
      } catch {
        button.textContent = 'Failed';
      }

      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        button.textContent = 'Copy';
        button.classList.remove('is-copied');
      }, 1800);
    });

    wrap.appendChild(button);
  });
}

initCodeCopy();

function initNoteToc(): void {
  const tocLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-toc-link]'));
  if (tocLinks.length === 0 || !('IntersectionObserver' in window)) return;

  const targets = tocLinks
    .map((link) => {
      const id = link.getAttribute('href')?.slice(1);
      const heading = id ? document.getElementById(id) : null;
      return heading ? { link, heading } : null;
    })
    .filter((pair): pair is { link: HTMLAnchorElement; heading: HTMLElement } => pair !== null);

  if (targets.length === 0) return;

  const setActive = (activeId: string) => {
    targets.forEach(({ link, heading }) => {
      link.classList.toggle('is-active', heading.id === activeId);
    });
  };

  setActive(targets[0].heading.id);

  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);

      if (visible.length > 0) {
        setActive(visible[0].target.id);
      }
    },
    { rootMargin: '-12% 0px -70% 0px', threshold: 0 }
  );

  targets.forEach(({ heading }) => observer.observe(heading));
}

initNoteToc();
