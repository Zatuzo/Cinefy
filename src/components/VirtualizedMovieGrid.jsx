import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';

const VIRTUALIZE_AFTER = 36;
const OVERSCAN_ROWS = 2;
const CARD_METADATA_HEIGHT = 52;

export default function VirtualizedMovieGrid({
  items,
  renderItem,
  itemKey,
  className,
  style,
  minColumnWidth = 180,
  columnGap = 18,
  rowGap = columnGap
}) {
  const containerRef = useRef(null);
  const [windowing, setWindowing] = useState({
    columns: 1,
    cardWidth: minColumnWidth,
    rowHeight: minColumnWidth * 1.5 + CARD_METADATA_HEIGHT,
    startRow: 0,
    endRow: 12
  });

  const updateWindow = useCallback(() => {
    const container = containerRef.current;
    if (!container || !items.length) return;

    const width = container.clientWidth;
    if (!width) return;

    const columns = Math.max(1, Math.floor((width + columnGap) / (minColumnWidth + columnGap)));
    const cardWidth = (width - columnGap * (columns - 1)) / columns;
    const rowHeight = Math.ceil(cardWidth * 1.5 + CARD_METADATA_HEIGHT);
    const rowPitch = rowHeight + rowGap;
    const rowCount = Math.ceil(items.length / columns);
    const containerTop = container.getBoundingClientRect().top;
    const viewportStart = Math.max(0, -containerTop);
    const viewportEnd = Math.max(0, window.innerHeight - containerTop);
    const startRow = Math.min(
      rowCount,
      Math.max(0, Math.floor(viewportStart / rowPitch) - OVERSCAN_ROWS)
    );
    const endRow = Math.min(
      rowCount,
      Math.max(startRow, Math.ceil(viewportEnd / rowPitch) + OVERSCAN_ROWS)
    );

    setWindowing((previous) => {
      if (
        previous.columns === columns &&
        previous.cardWidth === cardWidth &&
        previous.rowHeight === rowHeight &&
        previous.startRow === startRow &&
        previous.endRow === endRow
      ) {
        return previous;
      }
      return { columns, cardWidth, rowHeight, startRow, endRow };
    });
  }, [columnGap, items.length, minColumnWidth, rowGap]);

  useLayoutEffect(() => {
    if (items.length <= VIRTUALIZE_AFTER) return undefined;

    const container = containerRef.current;
    if (!container) return undefined;

    updateWindow();
    const resizeObserver = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(updateWindow);
    resizeObserver?.observe(container);
    window.addEventListener('scroll', updateWindow, { passive: true });
    window.addEventListener('resize', updateWindow);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('scroll', updateWindow);
      window.removeEventListener('resize', updateWindow);
    };
  }, [items.length, updateWindow]);

  if (items.length <= VIRTUALIZE_AFTER) {
    return (
      <div
        className={className}
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(auto-fill, minmax(${minColumnWidth}px, 1fr))`,
          gap: `${rowGap}px ${columnGap}px`,
          ...style
        }}
      >
        {items.map((item, index) => (
          <div key={itemKey(item, index)}>{renderItem(item, index)}</div>
        ))}
      </div>
    );
  }

  const rowCount = Math.ceil(items.length / windowing.columns);
  const firstItem = windowing.startRow * windowing.columns;
  const lastItem = Math.min(items.length, windowing.endRow * windowing.columns);
  const visibleItems = items.slice(firstItem, lastItem);
  const totalHeight = Math.max(0, rowCount * (windowing.rowHeight + rowGap) - rowGap);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ position: 'relative', height: totalHeight, ...style }}
    >
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          display: 'grid',
          gridTemplateColumns: `repeat(${windowing.columns}, minmax(0, 1fr))`,
          gridAutoRows: `${windowing.rowHeight}px`,
          gap: `${rowGap}px ${columnGap}px`,
          transform: `translateY(${windowing.startRow * (windowing.rowHeight + rowGap)}px)`
        }}
      >
        {visibleItems.map((item, offset) => {
          const index = firstItem + offset;
          return <div key={itemKey(item, index)}>{renderItem(item, index)}</div>;
        })}
      </div>
    </div>
  );
}
