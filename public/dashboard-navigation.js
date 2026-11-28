(function () {
  const links = Array.from(document.querySelectorAll('aside nav a[href^="#"]'));
  const overviewLink = links.find((link) => link.getAttribute('href') === '#overview');
  if (!overviewLink) return;

  const linksBySection = new Map();
  const sections = [];

  function activate(link) {
    if (!link) return;
    for (const navLink of links) {
      if (navLink === link) navLink.setAttribute('aria-current', 'location');
      else navLink.removeAttribute('aria-current');
    }
  }

  function activateHash() {
    const targetLink = links.find((link) => link.getAttribute('href') === window.location.hash);
    activate(targetLink || overviewLink);
  }

  for (const link of links) {
    const sectionId = link.getAttribute('href').slice(1);
    const section = document.getElementById(sectionId);
    if (!section || section === document.querySelector('main')) continue;
    linksBySection.set(section, link);
    sections.push(section);
    link.addEventListener('click', () => activate(link));
  }

  activateHash();
  window.addEventListener('hashchange', activateHash);

  if ('IntersectionObserver' in window && sections.length) {
    const observer = new IntersectionObserver((entries) => {
      const visibleSections = entries
        .filter((entry) => entry.isIntersecting)
        .sort((first, second) => first.boundingClientRect.top - second.boundingClientRect.top);
      if (visibleSections.length) activate(linksBySection.get(visibleSections[0].target));
    }, {
      rootMargin: '-20% 0px -65% 0px',
      threshold: 0
    });

    for (const section of sections) observer.observe(section);
  }

  window.addEventListener('scroll', () => {
    if (window.scrollY < 120) activate(overviewLink);
  }, { passive: true });
})();
