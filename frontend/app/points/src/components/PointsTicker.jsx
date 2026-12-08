import React from 'react';

export default function PointsTicker({ items, badge = 'WORM' }) {
  return (
    <div id="ticker">
      <div className="ticker-badge">
        <span className="dot-live" />
        <span>{badge}</span>
      </div>
      <div className="ticker-track-wrapper">
        <div className="ticker-track">
          {items.map((item, i) => (
            <div className="ticker-item" key={i}>
              <span className="label">{item.label}</span>
              <span className="sep" />
              <span className={item.className || (item.green ? 'val' : '')}>{item.val}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
