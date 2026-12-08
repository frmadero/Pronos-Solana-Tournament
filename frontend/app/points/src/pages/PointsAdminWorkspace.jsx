import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { solanaRequest } from '@app/lib/solanaApi.js';
import './PointsAdminWorkspace.css';

export function useAdminQueueData(url, field) {
  const [state, setState] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const revision = refresh;

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    solanaRequest(url, { signal: controller.signal }).then(
      data => {
        if (controller.signal.aborted) return;
        const rows = data?.[field];
        setState({ url, revision, data, rows: Array.isArray(rows) ? rows : null, error: !Array.isArray(rows) });
      },
      () => {
        if (!controller.signal.aborted) setState({ url, revision, rows: null, error: true });
      },
    );
    return () => controller.abort();
  }, [url, field, revision]);

  const current = state?.url === url && state?.revision === revision ? state : null;
  return {
    rows: current?.rows,
    data: current?.data,
    loading: Boolean(url) && current?.revision !== revision,
    error: current?.error,
    reload: () => setRefresh(value => value + 1),
    setRows: update => setState(prev => prev?.url === url && prev.rows
      ? { ...prev, rows: update(prev.rows) }
      : prev),
  };
}

export function AdminFilterGroup({ label, options, value, onChange }) {
  return (
    <div className="pb-admin-filter-group" role="group" aria-label={label}>
      <span className="pb-admin-filter-label">{label}</span>
      <div className="pb-admin-chips">
        {options.map(({ key, label: option }) => (
          <button className="pb-admin-chip" type="button" key={key} aria-pressed={value === key}
            onClick={() => onChange(key)}>{option}</button>
        ))}
      </div>
    </div>
  );
}

export function focusAdminQueuePanel(element) {
  element?.focus({ preventScroll: !window.matchMedia('(max-width: 820px)').matches });
}

export function AdminMarketQueue({ rows, queue, loading, error, onRetry, renderRowActions, children }) {
  const [params, setParams] = useSearchParams();
  const detail = useRef(null);
  const activeRow = useRef(null);
  const selectedId = params.get('item');
  const rowKey = row => String(row.queueId ?? row.id);
  const selected = rows?.find(row => rowKey(row) === selectedId);
  const displayed = selected || rows?.[0];
  const shouldFocusDetail = useRef(false);
  const returnToRow = useRef(null);

  function select(id) {
    const next = new URLSearchParams(params);
    if (id == null) {
      returnToRow.current = selectedId;
      next.delete('item');
    } else {
      if (String(id) === selectedId) {
        focusAdminQueuePanel(detail.current);
        return;
      }
      shouldFocusDetail.current = true;
      next.set('item', id);
    }
    setParams(next, { preventScrollReset: true });
  }

  useEffect(() => {
    if (shouldFocusDetail.current && selected) {
      shouldFocusDetail.current = false;
      focusAdminQueuePanel(detail.current);
    } else if (returnToRow.current && !selectedId) {
      returnToRow.current = null;
      focusAdminQueuePanel(activeRow.current);
    }
  }, [selected, selectedId]);

  if (loading) return <p className="pb-admin-message" role="status">Cargando mercados…</p>;
  if (error) return <div className="pb-admin-message pb-admin-error" role="alert">
    No se pudieron cargar los mercados.
    <button className="pb-admin-button" onClick={onRetry} type="button">Reintentar</button>
  </div>;
  if (!displayed) return (
    <div className="pb-admin-panel pb-admin-empty" role="status">
      <strong>{queue.hasFilters ? 'Sin coincidencias' : 'Sin mercados en esta vista'}</strong>
      {queue.hasFilters && <button className="pb-admin-button" onClick={queue.reset} type="button">Quitar filtros</button>}
    </div>
  );
  return (
    <div className="pb-admin-queue" data-selected={Boolean(selected)}>
      <section className="pb-admin-panel pb-admin-list" aria-label="Resultados">
        <div className="pb-admin-panel-heading"><h2>Mercados</h2><small>{rows.length} en esta vista</small></div>
        <div className="pb-admin-list-rows">
          {rows.map(row => {
            const actions = renderRowActions?.(row);
            const key = rowKey(row);
            const pressed = key === rowKey(displayed);
            return (
              <div key={key} className="pb-admin-queue-row" data-selected={pressed}>
                <button className="pb-admin-row" type="button" onClick={() => select(key)}
                  ref={key === returnToRow.current ? activeRow : null} aria-pressed={pressed}
                  aria-controls="pb-admin-queue-detail">
                  <span>
                    <strong>{row.question}</strong>
                    <small>#{row.id}{row.league || row.category ? ` · ${row.league || row.category}` : ''}</small>
                  </span>
                </button>
                {actions}
              </div>
            );
          })}
        </div>
      </section>
      <section className="pb-admin-detail" ref={detail} tabIndex={-1} id="pb-admin-queue-detail" aria-label="Detalle del mercado">
        <button className="pb-admin-button pb-admin-list-back" onClick={() => select(null)} type="button">← Volver a la lista</button>
        {children(displayed)}
      </section>
    </div>
  );
}
