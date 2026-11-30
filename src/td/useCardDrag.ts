import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { ConveyorItem } from './types';

export type PlacementItem = ConveyorItem & { conveyorIndex?: number; conveyorItem?: ConveyorItem };
type CardDrag = { item: PlacementItem; x: number; y: number };
type Gesture = CardDrag & { pointerId: number; startX: number; startY: number; active: boolean; element: HTMLElement };

export function useCardDrag({ blocked, mapKey, onStart, onDrop }: {
  blocked: boolean;
  mapKey: unknown;
  onStart: () => void;
  onDrop: (item: PlacementItem, x: number, y: number) => void;
}) {
  const [drag, setDrag] = useState<CardDrag | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const suppressClickUntil = useRef(0);
  const callbacks = useRef({ blocked, onStart, onDrop });
  callbacks.current = { blocked, onStart, onDrop };

  const finish = (drop: boolean, x?: number, y?: number) => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    gestureRef.current = null;
    setDrag(null);
    if (gesture.active) suppressClickUntil.current = Date.now() + 700;
    if (gesture.element.hasPointerCapture(gesture.pointerId)) gesture.element.releasePointerCapture(gesture.pointerId);
    if (drop && gesture.active && !callbacks.current.blocked) {
      callbacks.current.onDrop(gesture.item, x ?? gesture.x, y ?? gesture.y);
    }
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  useEffect(() => { finishRef.current(false); }, [blocked, mapKey]);

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const gesture = gestureRef.current;
      if (!gesture || event.pointerId !== gesture.pointerId) return;
      if (callbacks.current.blocked) { finishRef.current(false); return; }
      const dx = event.clientX - gesture.startX;
      const dy = event.clientY - gesture.startY;
      if (!gesture.active) {
        if (Math.hypot(dx, dy) < 8) return;
        // Keep vertical touch gestures available to the scrolling card list.
        if (event.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx)) {
          finishRef.current(false);
          return;
        }
        gesture.active = true;
        callbacks.current.onStart();
      }
      event.preventDefault();
      gesture.x = event.clientX;
      gesture.y = event.clientY;
      setDrag({ item: gesture.item, x: gesture.x, y: gesture.y });
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId === gestureRef.current?.pointerId) finishRef.current(true, event.clientX, event.clientY);
    };
    const cancel = (event: PointerEvent) => {
      if (event.pointerId === gestureRef.current?.pointerId) finishRef.current(false);
    };
    const blur = () => finishRef.current(false);
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') finishRef.current(false); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', blur);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', blur);
      window.removeEventListener('keydown', key);
      const gesture = gestureRef.current;
      gestureRef.current = null;
      if (gesture?.element.hasPointerCapture(gesture.pointerId)) gesture.element.releasePointerCapture(gesture.pointerId);
    };
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>, item: PlacementItem) => {
    if (callbacks.current.blocked || !event.isPrimary || event.button !== 0) return;
    finishRef.current(false);
    suppressClickUntil.current = 0;
    gestureRef.current = { item, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY,
      pointerId: event.pointerId, active: false, element: event.currentTarget };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerDownCapture = (event: ReactPointerEvent) => {
    if (!event.isPrimary) finishRef.current(false);
    else suppressClickUntil.current = 0;
  };
  const onClickCapture = (event: ReactMouseEvent) => {
    if (Date.now() >= suppressClickUntil.current || event.detail === 0) return;
    event.preventDefault();
    event.stopPropagation();
    suppressClickUntil.current = 0;
  };
  const onLostPointerCapture = (event: ReactPointerEvent) => {
    if (event.pointerId === gestureRef.current?.pointerId) finishRef.current(false);
  };
  return { drag, onPointerDown, onPointerDownCapture, onClickCapture, onLostPointerCapture };
}
