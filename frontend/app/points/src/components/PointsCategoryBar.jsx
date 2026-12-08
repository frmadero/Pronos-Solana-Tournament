import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import { useT } from '@app/lib/i18n.js';
import { Pill } from '../ui/index.jsx';

export const CATEGORY_TABS = [
  { slug: 'all', tKey: 'points.cat.trending' },
  { slug: 'mexico', tKey: 'points.cat.mexico' },
  { slug: 'deportes', tKey: 'points.cat.deportes' },
  { slug: 'esports', tKey: 'points.cat.esports' },
  { slug: 'musica', tKey: 'points.cat.musica' },
  { slug: 'politica', tKey: 'points.cat.politica' },
  { slug: 'crypto', tKey: 'points.cat.crypto' },
  { slug: 'finanzas', tKey: 'points.cat.finanzas' },
  { slug: 'weather', tKey: 'points.topic.weather' },
  { slug: 'neta', tKey: 'points.cat.neta' },
  { slug: 'resueltos', tKey: 'points.cat.resueltos' },
];

export function activeSlugFromLocation(pathname, params) {
  if (params?.slug) return params.slug;
  if (pathname === '/' || pathname === '') return 'all';
  const m = pathname.match(/^\/c\/([^/]+)/);
  return m ? m[1] : null; // null on unrelated pages (market detail, portfolio)
}

export default function PointsCategoryBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const t = useT();
  const active = activeSlugFromLocation(location.pathname, params);
  const filtersRef = useRef(null);
  const [clippedStart, setClippedStart] = useState(false);
  const [clippedEnd, setClippedEnd] = useState(false);

  useEffect(() => {
    const filters = filtersRef.current;
    const first = filters?.firstElementChild;
    const last = filters?.lastElementChild;
    if (!first || !last || typeof IntersectionObserver !== 'function') return undefined;

    const observer = new IntersectionObserver(entries => {
      for (const { target, intersectionRatio } of entries) {
        const clipped = intersectionRatio < 0.999;
        if (target === first) setClippedStart(clipped);
        if (target === last) setClippedEnd(clipped);
      }
    }, { root: filters, threshold: 0.999 });
    observer.observe(first);
    observer.observe(last);
    return () => observer.disconnect();
  }, []);

  function handleClick(slug) {
    if (slug === 'all') navigate('/');
    else navigate(`/c/${slug}`);
  }

  return (
    <nav className="category-bar points-category-bar" aria-label={t('points.cat.navigation')}>
      <div className="category-bar-inner">
        <div
          className="market-filters"
          ref={filtersRef}
          data-overflow-start={clippedStart || undefined}
          data-overflow-end={clippedEnd || undefined}
        >
          {CATEGORY_TABS.map(cat => (
            <Pill
              as="button"
              type="button"
              key={cat.slug}
              className={cat.slug === 'neta' ? 'points-category-pill points-category-pill--neta' : 'points-category-pill'}
              aria-current={active === cat.slug ? 'page' : undefined}
              onClick={() => handleClick(cat.slug)}
            >
              {cat.label || t(cat.tKey)}
            </Pill>
          ))}
        </div>
      </div>
    </nav>
  );
}
